# GE Finance independent backup operator guide

The authoritative data is the private D1 payment ledger. The backup agent is
intentionally run from an independently controlled trusted host, not GitHub
Actions or a public web page. It uses AES-256-GCM authenticated encryption,
unique archive names, an immutable upload to a separately authenticated Google
Drive rclone remote, a fresh download from that remote, SHA-256 comparison,
and an isolated SQLite restore check. The backup proof records counts and hash,
not private order contents. Existing archives are never pruned by the agent.

## One-time setup (no real funds required)
1. Provision and migrate the private payment Worker D1 database. Keep payment
   flags false. Install Python 3.10+, `pip install cryptography`, Wrangler and
   rclone. Authenticate Wrangler to an appropriately restricted Cloudflare
   account. Configure a separate Google Drive rclone remote, e.g.
   `gefinance:`, with restricted sharing. Verify the destination is actually
   the intended independent account; do not use a Cloudflare-backed remote.
2. On an encrypted, access-restricted local drive create separate directories
   for the key, plaintext temporary work, and encrypted archives. Never use a
   public/shared/synchronized directory for the key or plaintext. Create key:
   `python backup_finance.py init-key --key-file PATH_TO_KEY`. Make a secure
   offline recovery copy controlled by the trustees. Loss of the key makes
   encrypted archives unrecoverable. Do not send it to ChatGPT or GitHub.
3. Set a high-entropy `FINANCE_BACKUP_TOKEN` Worker secret, and the same value
   in the backup agent host's protected environment as
   `GE_FINANCE_BACKUP_TOKEN`. Do not put tokens in command lines, logs, or
   shared configuration files. Use the exact deployed HTTPS Worker URL.
4. Run (replace paths and the Worker URL; Windows Task Scheduler or cron can
   use the same command under a dedicated account):

   ```text
   python backup_finance.py backup --key-file PATH_TO_KEY --local-dir PRIVATE_ARCHIVE_DIR --secure-temp PRIVATE_ENCRYPTED_TEMP_DIR --remote gefinance:GE-Financial-Backups --config PATH_TO_PAYMENT_WRANGLER_TOML --proof-url https://YOUR_PAYMENT_WORKER/internal/backup-proof
   ```

5. Schedule daily, monitor nonzero exit codes and ensure Back Room FINANCE
   shows the latest proof. Missing/stale proof (36h) blocks *new* payments,
   but customer recovery and existing payment callbacks remain available.
   A proof is reported by the trusted agent, not independent evidence that
   the provider will retain data forever. Verify account recovery, permissions,
   retention, immutable/offline copies and periodic manual restore drills.

## Recovery
Use `python backup_finance.py verify --key-file PATH_TO_KEY --archive PATH_TO_ARCHIVE`
to decrypt into memory and restore-check without altering production. For real
disaster recovery, decrypt on a secured isolated host, import into a new D1
database, validate counts and reconcile with BTCPay/wallet statements; revoke
all restored sessions and recovery codes before connecting the application.
Do not overwrite production without a verified recovery plan.

This backs up the GE private D1 orders, journal and customer records. BTCPay
invoice exports, blockchain receipt reconciliation, private master audio,
copyright and royalty records, and accounting/tax archives need their own
verified backup and retention processes. No provider is infallible; no system
can guarantee records are never lost. The agent has not been installed or
scheduled merely by committing this file.
