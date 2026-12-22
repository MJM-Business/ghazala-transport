"""Verified Ghazala SQLite backup/recovery. Never overwrite a live database."""
from pathlib import Path
from datetime import datetime, timezone
from contextlib import closing
import argparse
import json
import os
import re
import shutil
import sqlite3
import tempfile
import uuid

ROOT = Path(__file__).resolve().parents[1]
DB = Path(os.environ.get("GHAZALA_DB_PATH") or (ROOT/"work"/"ghazala.sqlite3")).expanduser().resolve()
REQUIRED = {"users", "shipments", "shipment_events", "branches", "schema_migrations"}
LIMIT = 128 * 1024 * 1024  # Verified, bounded whole-file encryption.
PREFIX = re.compile(r"ghazala-\d{8}T\d{12}Z-[0-9a-f]{12}\.sqlite3(?:\.fernet)?$")

def readonly(path):
    path = Path(path).resolve(strict=True)
    if not path.is_file(): raise ValueError("Database must be an existing file.")
    return sqlite3.connect(path.as_uri()+"?mode=ro", uri=True, timeout=30)

def verify(path):
    with closing(readonly(path)) as c:
        c.execute("BEGIN")
        if c.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("SQLite integrity check failed.")
        tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not REQUIRED <= tables: raise ValueError("Not an initialized Ghazala database.")
        if not c.execute("SELECT 1 FROM users WHERE is_active=1 LIMIT 1").fetchone():
            raise ValueError("Database has no active user.")
        if c.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Foreign key check failed.")
        counts = {table: c.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0] for table in sorted(REQUIRED)}
    return {"integrity":"ok", "foreign_key_issues":0, "counts":counts, "bytes":Path(path).stat().st_size}

def snapshot(source, target):
    with closing(readonly(source)) as src, closing(sqlite3.connect(target, timeout=30)) as dest:
        src.backup(dest)
        dest.commit()
        if dest.execute("PRAGMA journal_mode=DELETE").fetchone()[0].lower() != "delete":
            raise ValueError("Could not create a standalone snapshot.")
    return verify(target)

def read_limited(path, limit):
    with Path(path).open("rb") as f: data = f.read(limit+1)
    if len(data)>limit: raise ValueError("Encrypted backup size limit exceeded.")
    return data

def cipher(key):
    from cryptography.fernet import Fernet
    return Fernet(read_limited(key,128))

def private_key(key,output_dir=None):
    key=Path(key).expanduser().resolve()
    if ROOT in key.parents: raise ValueError("Keep the recovery key outside the source checkout.")
    if output_dir is not None and (key==output_dir or output_dir in key.parents):
        raise ValueError("Keep the recovery key outside the backup destination.")
    for name in ("OneDrive","OneDriveConsumer","OneDriveCommercial"):
        if os.environ.get(name) and Path(os.environ[name]).resolve() in key.parents:
            raise ValueError("Keep recovery keys outside synced storage.")
    return key

def make_key(key):
    from cryptography.fernet import Fernet
    key=private_key(key)
    # Caller creates a private directory and restricts Windows ACLs in advance.
    with os.fdopen(os.open(key,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),"wb") as f:
        f.write(Fernet.generate_key()); f.flush(); os.fsync(f.fileno())
    return {"key_created":True}

def copy_exclusive(data_path, output):
    created=False
    try:
        with os.fdopen(os.open(output,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),"wb") as f:
            created=True
            with Path(data_path).open("rb") as source: shutil.copyfileobj(source,f)
            f.flush(); os.fsync(f.fileno())
    except BaseException:
        if created: Path(output).unlink(missing_ok=True)
        raise

def recover(source, output, live, key=None):
    source=Path(source).resolve(strict=True); output=Path(output).expanduser().resolve()
    live=Path(live).expanduser().resolve()
    if output in (source,live) or output.suffix.lower()!=".sqlite3":
        raise ValueError("Recovery requires a separate new .sqlite3 file.")
    if any(os.path.lexists(str(output)+suffix) for suffix in ("","-wal","-shm","-journal")):
        raise FileExistsError("Recovery target already exists.")
    if key is None and source.suffix==".fernet": raise ValueError("An encrypted backup needs a recovery key.")
    with tempfile.TemporaryDirectory(prefix=".ghz-recover-",dir=output.parent) as folder:
        temp=Path(folder)/"recovered.sqlite3"
        if key is not None:
            data=cipher(key).decrypt(read_limited(source,LIMIT*2))
            if len(data)>LIMIT: raise ValueError("Recovery size limit exceeded.")
            temp.write_bytes(data)
            result=verify(temp)
        else:
            result=snapshot(source,temp)
        copy_exclusive(temp,output)
        try:
            after=verify(output)
            if after["counts"]!=result["counts"]:raise ValueError("Recovery verification mismatch.")
        except BaseException:
            output.unlink(missing_ok=True); raise
    return {"file":str(output),"recovery":"passed",**after}

def backup(database, output_dir, key=None, keep=None):
    database=Path(database).resolve(strict=True)
    directory=Path(output_dir).expanduser().resolve()
    if keep is not None and keep<1: raise ValueError("Retention must be at least one backup.")
    if key is not None:
        key=private_key(key,directory)
        crypto=cipher(key)
    directory.mkdir(parents=True,exist_ok=True)
    now=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    target=directory/f"ghazala-{now}-{uuid.uuid4().hex[:12]}.sqlite3"
    if key is not None: target=target.with_suffix(".sqlite3.fernet")
    # Keep plaintext temporary data on the database's local volume, not in the sync folder.
    with tempfile.TemporaryDirectory(prefix=".ghz-snapshot-",dir=database.parent) as folder:
        plain=Path(folder)/"snapshot.sqlite3"; verified=snapshot(database,plain)
        payload=plain
        if key is not None:
            payload=Path(folder)/"snapshot.fernet"
            payload.write_bytes(crypto.encrypt(read_limited(plain,LIMIT)))
            recovered=Path(folder)/"test-restore.sqlite3"
            result=recover(payload,recovered,database,key)
            if result["counts"]!=verified["counts"]:raise ValueError("Encrypted recovery mismatch.")
        # Publish complete content through a temporary file in the destination.
        fd,staging=tempfile.mkstemp(prefix=".ghz-encrypted-" if key else ".ghz-copy-",dir=directory)
        os.close(fd)
        try:
            with open(staging,"wb") as f, payload.open("rb") as source:
                shutil.copyfileobj(source,f); f.flush(); os.fsync(f.fileno())
            # Unique name means existing confirmed copies are not replaced.
            if target.exists(): raise FileExistsError("Backup target exists.")
            os.rename(staging,target)
        finally:
            Path(staging).unlink(missing_ok=True)
    # Optional, explicitly requested retention, only managed-format files of same type.
    if keep is not None:
        suffix=".sqlite3.fernet" if key else ".sqlite3"
        previous=sorted((p for p in directory.iterdir() if p.is_file() and not p.is_symlink() and PREFIX.fullmatch(p.name) and p.name.endswith(suffix)),key=lambda p:p.name,reverse=True)
        for old in previous[keep:]:
            if old!=target: old.unlink()
    return {"file":str(target),"encrypted":key is not None,"cloud_verified":False,**verified}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--database",default=str(DB))
    p.add_argument("--output-dir",default=None)
    p.add_argument("--keep",type=int,default=None,help="Optional retention; default preserves all copies.")
    p.add_argument("--key-file",help="Existing key outside checkout and backup destination.")
    p.add_argument("--generate-key",action="store_true")
    p.add_argument("--recover-from")
    p.add_argument("--recover-to")
    p.add_argument("--verify",help="Verify a plaintext backup/database.")
    a=p.parse_args()
    try:
        db=Path(a.database).expanduser().resolve()
        if a.generate_key:
            if not a.key_file:raise ValueError("Specify --key-file.")
            result=make_key(a.key_file)
        elif a.recover_from or a.recover_to:
            if not a.recover_from or not a.recover_to:raise ValueError("Specify recovery source and new output.")
            result=recover(a.recover_from,a.recover_to,db,a.key_file)
        elif a.verify: result=verify(a.verify)
        else: result=backup(db,a.output_dir or os.environ.get("GHZ_BACKUP_DIR") or db.parent/"backups",a.key_file,a.keep)
        print(json.dumps(result,indent=2))
    except Exception as exc:
        p.exit(1,"Backup/recovery failed: "+type(exc).__name__+"\n")

if __name__=="__main__":main()
