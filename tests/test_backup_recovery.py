import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from scripts import backup_db as b

class BackupRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.db=self.root/"live.sqlite3"
        self.key=self.root/"secret.key"
        self.backups=self.root/"backups"
        with closing(sqlite3.connect(self.db)) as c, c:
            c.executescript("CREATE TABLE users(id INTEGER PRIMARY KEY,is_active INTEGER);"
                            "INSERT INTO users VALUES(1,1);"
                            "CREATE TABLE branches(id INTEGER PRIMARY KEY);"
                            "CREATE TABLE shipments(id INTEGER PRIMARY KEY, branch_id REFERENCES branches(id));"
                            "CREATE TABLE shipment_events(id INTEGER PRIMARY KEY);"
                            "CREATE TABLE schema_migrations(id INTEGER PRIMARY KEY);"
                            "INSERT INTO branches VALUES(1);")
        b.make_key(self.key)

    def test_encrypted_wal_roundtrip_and_tamper(self):
        with closing(sqlite3.connect(self.db)) as c, c:
            c.execute("PRAGMA journal_mode=WAL")
            c.execute("INSERT INTO shipments VALUES(1,1)")
            c.commit()
            result=b.backup(self.db,self.backups,self.key)
            self.assertTrue(result["encrypted"])
            self.assertFalse(result["cloud_verified"])
            self.assertEqual(result["counts"]["shipments"],1)
            target=Path(result["file"])
            self.assertFalse(target.read_bytes().startswith(b"SQLite format 3"))
            recovered=self.root/"recovered.sqlite3"
            self.assertEqual(b.recover(target,recovered,self.db,self.key)["counts"]["shipments"],1)
            with self.assertRaises(FileExistsError): b.recover(target,recovered,self.db,self.key)
            with self.assertRaises(ValueError): b.recover(target,self.db,self.db,self.key)
            wrong=self.root/"other.key"; b.make_key(wrong)
            for key in (wrong,self.key):
                if key==self.key:
                    data=bytearray(target.read_bytes()); data[20]^=1; target.write_bytes(data)
                with self.assertRaises(Exception): b.recover(target,self.root/"failed.sqlite3",self.db,key)
                self.assertFalse((self.root/"failed.sqlite3").exists())

    def test_missing_source_and_retention(self):
        with self.assertRaises(FileNotFoundError): b.backup(self.root/"missing.sqlite3", self.backups)
        self.assertFalse((self.root/"missing.sqlite3").exists())
        self.backups.mkdir()
        unrelated=self.backups/"manual.sqlite3"; unrelated.write_text("preserve")
        first=b.backup(self.db,self.backups)
        second=b.backup(self.db,self.backups)
        self.assertTrue(Path(first["file"]).exists())
        third=b.backup(self.db,self.backups,keep=1)
        self.assertFalse(Path(first["file"]).exists())
        self.assertFalse(Path(second["file"]).exists())
        self.assertTrue(Path(third["file"]).exists())
        self.assertTrue(unrelated.exists())

    def test_key_cannot_be_in_backup_destination(self):
        self.backups.mkdir()
        key=self.backups/"key"; b.make_key(key)
        with self.assertRaises(ValueError): b.backup(self.db,self.backups,key)
        with self.assertRaises(FileExistsError): b.make_key(key)

    def test_invalid_database_is_not_published(self):
        with closing(sqlite3.connect(self.db)) as c, c:
            c.execute("INSERT INTO shipments VALUES(1,999)")
        with self.assertRaises(ValueError): b.backup(self.db,self.backups,self.key)
        self.assertEqual(list(self.backups.iterdir()),[])

if __name__=="__main__": unittest.main()
