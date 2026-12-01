#!/usr/bin/env python3
"""GE Finance: encrypted D1 export, independent rclone upload/readback, restore proof.

Install Python 3.10+, cryptography, Wrangler and rclone on a trusted
operator-controlled machine. No plaintext export or encryption key belongs
in a repository or synchronized directory. See BACKUP.md.
"""
import argparse
import hashlib
import json
import os
import secrets
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC = b"GE-FINANCE-BACKUP-1\n"
MAX_BYTES = 128 * 1024 * 1024
REQUIRED = {"orders", "financial_events", "customer_recovery",
            "customer_sessions", "recovery_rate", "financial_backup_runs", "order_customer_details"}

def key_from(path):
    key = Path(path).read_bytes()
    if len(key) != 32:
        raise ValueError("Backup key must be exactly 32 random bytes")
    return key

def init_key(path):
    # Exclusive create, never overwrite a recovery key.
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "wb") as stream:
        stream.write(secrets.token_bytes(32))
    print("New backup key created. Make a separate protected recovery copy.")

def encrypt(sql, key):
    if not sql or len(sql) > MAX_BYTES:
        raise ValueError("Invalid or oversized D1 export")
    nonce = secrets.token_bytes(12)
    return MAGIC + nonce + AESGCM(key).encrypt(nonce, sql, MAGIC)

def decrypt(archive, key):
    if not archive.startswith(MAGIC) or len(archive) > MAX_BYTES + 128:
        raise ValueError("Not a supported GE finance archive")
    start = len(MAGIC)
    return AESGCM(key).decrypt(archive[start:start+12], archive[start+12:], MAGIC)

def restore_counts(sql):
    # Only a trusted D1 export or authenticated archive is eligible.
    # No production database is touched by this restore check.
    db = sqlite3.connect(":memory:")
    try:
        db.enable_load_extension(False)
        db.executescript(sql.decode("utf-8"))
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not REQUIRED.issubset(tables):
            raise ValueError("Financial or customer schema incomplete")
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("SQLite integrity check failed")
        if db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Financial foreign key check failed")
        return {
            "orderCount": db.execute("SELECT COUNT(*) FROM orders").fetchone()[0],
            "eventCount": db.execute("SELECT COUNT(*) FROM financial_events").fetchone()[0],
        }
    finally:
        db.close()

def digest(blob):
    return hashlib.sha256(blob).hexdigest()

def command(name, *args):
    exe = shutil.which(name)
    if not exe:
        raise RuntimeError(name + " is not installed")
    # Keep provider outputs out of logs: failures may include private URLs.
    result = subprocess.run([exe, *map(str, args)], capture_output=True, timeout=600)
    if result.returncode:
        raise RuntimeError(name + " failed; inspect the provider on the trusted host")

def report_proof(url, proof):
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.path != "/internal/backup-proof" or parsed.query or parsed.fragment:
        raise ValueError("Backup proof URL must be the configured HTTPS Worker endpoint")
    token = os.environ.get("GE_FINANCE_BACKUP_TOKEN")
    if not token:
        raise RuntimeError("GE_FINANCE_BACKUP_TOKEN missing")
    request = Request(url, method="POST", headers={"Authorization": "Bearer " + token,
                      "Content-Type": "application/json"}, data=json.dumps(proof).encode())
    # No redirects to another endpoint with authorization.
    from urllib.request import build_opener, HTTPRedirectHandler
    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    with build_opener(NoRedirect()).open(request, timeout=20) as res:
        if res.status != 200 or json.loads(res.read()).get("ok") is not True:
            raise RuntimeError("Backup proof not accepted")

def backup(args):
    key = key_from(args.key_file)
    local_dir = Path(args.local_dir).resolve()
    secure_temp = Path(args.secure_temp).resolve()
    local_dir.mkdir(parents=True, exist_ok=True)
    if not secure_temp.is_dir():
        raise ValueError("Create a private, encrypted temporary directory first")
    if secure_temp == local_dir or local_dir in secure_temp.parents:
        raise ValueError("Plaintext temporary storage must be outside the archive directory")
    remote = args.remote.rstrip("/")
    remote_name, sep, prefix = remote.partition(":")
    if not sep or not prefix or len(remote_name) < 2:
        raise ValueError("Use an independently configured rclone remote, not a local path")
    # Verify rclone backend is not Cloudflare/R2 or local. Remote aliases and
    # crypt wrappers must be independently reviewed before production use.
    exe = shutil.which("rclone")
    if not exe:
        raise RuntimeError("rclone is not installed")
    configuration = subprocess.run([exe, "config", "dump"], capture_output=True, timeout=20, check=True)
    config = json.loads(configuration.stdout)
    backend = config.get(remote_name, {}).get("type")
    if backend != "drive":
        raise ValueError("This backup agent requires an independently owned Google Drive remote")
    # D1 export requires plaintext briefly on the trusted encrypted filesystem.
    # Temporary files are cleaned on normal errors; use full disk encryption.
    with tempfile.TemporaryDirectory(prefix="ge-finance-", dir=secure_temp) as temp:
        temp = Path(temp)
        sql_path = temp / "export.sql"
        command("wrangler", "d1", "export", args.database, "--remote", "--output", sql_path, "--config", Path(args.config).resolve())
        if sql_path.stat().st_size > MAX_BYTES:
            raise ValueError("Database exceeds backup agent limit")
        sql = sql_path.read_bytes()
        counts = restore_counts(sql)
        sealed = encrypt(sql, key)
        del sql
        sql_path.unlink()
        checksum = digest(sealed)
        now = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        archive_id = "ge-finance-" + now + "-" + checksum[:12] + ".sql.gebackup"
        archive = local_dir / archive_id
        with archive.open("xb") as stream:
            stream.write(sealed)
            stream.flush()
            os.fsync(stream.fileno())
        if digest(archive.read_bytes()) != checksum:
            raise RuntimeError("Local archive readback mismatch")
        remote_file = remote + "/" + archive_id
        command("rclone", "copyto", archive, remote_file, "--immutable")
        readback = temp / "independent-copy.gebackup"
        command("rclone", "copyto", remote_file, readback)
        copy = readback.read_bytes()
        if digest(copy) != checksum or restore_counts(decrypt(copy, key)) != counts:
            raise RuntimeError("Independent archive readback/restore mismatch")
        proof = {"archiveId": archive_id, "sha256": checksum,
                 "completedAt": int(time.time() * 1000), **counts,
                 "restoreVerified": True, "remoteReadback": True}
        # Only non-sensitive proof metadata is sent; never keys or orders.
        if args.proof_url:
            report_proof(args.proof_url, proof)
        else:
            raise RuntimeError("Backup exists but the financial service was not notified; configure --proof-url")
        (local_dir / (archive_id + ".json")).write_text(json.dumps(proof, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(proof, indent=2))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="action", required=True)
    key = subs.add_parser("init-key")
    key.add_argument("--key-file", required=True)
    verify = subs.add_parser("verify")
    verify.add_argument("--key-file", required=True)
    verify.add_argument("--archive", required=True)
    run = subs.add_parser("backup")
    for option in ("key-file", "local-dir", "secure-temp", "remote", "config", "proof-url"):
        run.add_argument("--" + option, required=True)
    run.add_argument("--database", default="ge-support-orders")
    args = parser.parse_args()
    try:
        if args.action == "init-key":
            init_key(args.key_file)
        elif args.action == "verify":
            blob = Path(args.archive).read_bytes()
            print(json.dumps({"sha256": digest(blob), **restore_counts(decrypt(blob, key_from(args.key_file)))}, indent=2))
        else:
            backup(args)
    except Exception as exc:
        # Never dump raw SQL, email, tokens, provider headers or traceback.
        print("GE Finance backup not verified: " + type(exc).__name__ + ". Check local setup and provider status.", file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    main()
