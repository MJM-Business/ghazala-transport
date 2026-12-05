"""Safe SQLite backup utility for Ghazala Transport cloud deployments."""
from pathlib import Path
from datetime import datetime, timezone
import argparse
import os
import sqlite3

ROOT=Path(__file__).resolve().parents[1]
DB=Path(os.environ.get("GHAZALA_DB_PATH") or (ROOT/"work"/"ghazala.sqlite3")).expanduser().resolve()

def main():
    parser=argparse.ArgumentParser(description="Backup the Ghazala Transport SQLite database")
    parser.add_argument("--output-dir",default=os.environ.get("GHZ_BACKUP_DIR") or str(DB.parent/"backups"))
    parser.add_argument("--keep",type=int,default=14)
    args=parser.parse_args()

    output_dir=Path(args.output_dir).expanduser().resolve()
    output_dir.mkdir(parents=True,exist_ok=True)
    stamp=datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    target=output_dir/f"ghazala-{stamp}.sqlite3"

    source=sqlite3.connect(DB)
    dest=sqlite3.connect(target)
    try:
        with dest:
            source.backup(dest)
    finally:
        dest.close()
        source.close()

    backups=sorted(output_dir.glob("ghazala-*.sqlite3"),key=lambda p:p.stat().st_mtime,reverse=True)
    for old in backups[max(1,args.keep):]:
        old.unlink(missing_ok=True)

    print(target)

if __name__=="__main__":
    main()
