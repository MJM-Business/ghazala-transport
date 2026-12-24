"""Encrypted backup and migration rehearsal. Never migrate or replace the source DB."""
import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from backup_db import ROOT, backup, recover, readonly, verify

def quote(name):
    return '"' + name.replace('"', '""') + '"'

def catalog(path):
    with closing(readonly(path)) as c:
        tables = [r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
        return {t: [r[1] for r in c.execute("PRAGMA table_info(" + quote(t) + ")")] for t in tables}

def fingerprints(path, columns):
    # Use sorted digests, so row order and newly added columns cannot produce false mismatches.
    out = {}
    with closing(readonly(path)) as c:
        present = catalog(path)
        for table, names in sorted(columns.items()):
            if table not in present or not set(names) <= set(present[table]):
                out[table] = None
                continue
            fields = ",".join(quote(n) for n in names)
            rows = c.execute("SELECT " + fields + " FROM " + quote(table))
            def row_hash(row):
                h = hashlib.sha256()
                for value in row:
                    part = value if isinstance(value,bytes) else repr(value).encode("utf-8")
                    h.update(type(value).__name__.encode()+b":" + str(len(part)).encode()+b":" + part)
                return h.digest()
            digests = sorted(row_hash(row) for row in rows)
            out[table] = (len(digests),hashlib.sha256(b"".join(digests)).hexdigest())
    return out

def rehearse(database, output, key):
    database = Path(database).resolve(strict=True)
    # The source is only opened by the verified read-only backup implementation.
    result = backup(database, output, key)
    report = {"backup_file":result["file"],"encrypted":True,"backup_verified":True,
              "migration_rehearsal":"failed","live_database_changed":False}
    with tempfile.TemporaryDirectory(prefix=".ghz-upgrade-",dir=database.parent) as folder:
        clone = Path(folder)/"rehearsal.sqlite3"
        recover(result["file"], clone, database, key)
        columns = catalog(clone)
        before = fingerprints(clone, columns)
        env = {k:v for k,v in os.environ.items() if not k.startswith(("TWILIO_","SMTP_","GHZ_","GHAZALA_"))}
        env.update(APP_ENV="development", GHAZALA_DB_PATH=str(clone), PUBLIC_BASE_URL="")
        # No HTTP listener and no provider credentials.
        for _ in range(2):
            run = subprocess.run([sys.executable,"-c","import server; server.init_db()"],
                                 cwd=ROOT,env=env,capture_output=True,timeout=180)
            if run.returncode:
                report["reason"]="Migration failed on isolated copy; inspect locally before upgrading."
                return report
        verified=verify(clone)
        after=fingerprints(clone, columns)
        changed=[t for t in before if t!="schema_migrations" and before[t]!=after[t]]
        report.update(migration_rehearsal="review_required" if changed else "passed",
                      changed_existing_tables=changed,
                      table_counts_after=verified["counts"],
                      integrity=verified["integrity"])
    return report

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--database",required=True)
    p.add_argument("--output-dir",required=True)
    p.add_argument("--key-file",required=True)
    args=p.parse_args()
    try:
        result=rehearse(args.database,args.output_dir,args.key_file)
        print(json.dumps(result,indent=2))
        return 0 if result["migration_rehearsal"]=="passed" else 2
    except Exception as exc:
        print(json.dumps({"migration_rehearsal":"failed","error_type":type(exc).__name__}))
        return 1

if __name__=="__main__":
    raise SystemExit(main())
