import importlib.util
import pathlib
import sqlite3
import unittest
from cryptography.exceptions import InvalidTag

root = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("backup_finance", root / "support/payments/backup_finance.py")
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)

class FinanceBackup(unittest.TestCase):
    def setUp(self):
        db = sqlite3.connect(":memory:")
        db.executescript((root / "support/payments/schema.sql").read_text())
        db.execute("INSERT INTO orders (id,created_at,updated_at,status,total_cents,email,items_json,access_hash) VALUES ('order1','2026-11-30T00:00:00.000Z','2026-11-30T00:00:00.000Z','paid_unfulfilled',100,'test@example.invalid','[]','hash')")
        db.execute("INSERT INTO financial_events VALUES ('event1','order1','test',NULL,'2026-11-30T00:00:00.000Z','{}')")
        db.commit()
        self.sql = ("\n".join(db.iterdump()) + "\n").encode()
        db.close()
        self.key = b"x"*32
    def test_roundtrip(self):
        sealed = backup.encrypt(self.sql, self.key)
        self.assertNotIn(b"test@example.invalid", sealed)
        self.assertEqual(backup.restore_counts(backup.decrypt(sealed, self.key)), {"orderCount":1,"eventCount":1})
        self.assertNotEqual(sealed, backup.encrypt(self.sql,self.key))
    def test_tamper_and_wrong_key(self):
        sealed = backup.encrypt(self.sql,self.key)
        with self.assertRaises(InvalidTag):
            backup.decrypt(sealed[:-1]+bytes([sealed[-1]^1]),self.key)
        with self.assertRaises(InvalidTag):
            backup.decrypt(sealed,b"y"*32)
    def test_missing_tables(self):
        with self.assertRaises(ValueError):
            backup.restore_counts(b"CREATE TABLE orders(id TEXT);")

if __name__ == "__main__":
    unittest.main()
