"""Read-only production gate; run after migrations and before public exposure."""
import argparse
import hashlib
import hmac
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from backup_db import verify, readonly
from contextlib import closing

# Known development seed credentials; never print candidates or account details.
DEFAULTS = ("Admin123!", "Manager123!", "Employee123!", "GhazalaJazan2026!",
            "POSJeddah2026!", "POSJazan2026!")

def known_default(encoded):
    try:
        kind,salt,digest=encoded.split("$")
        if kind!="pbkdf2_sha256": return False
        return any(hmac.compare_digest(hashlib.pbkdf2_hmac("sha256",p.encode(),bytes.fromhex(salt),240000).hex(),digest) for p in DEFAULTS)
    except (ValueError,AttributeError): return False

def inspect(database, env):
    checks={}
    path=Path(database).expanduser()
    checks["absolute_database_path"]=path.is_absolute()
    checks["explicit_persistent_storage"]=env.get("GHZ_REQUIRE_PERSISTENT_DB","").lower() in ("1","true","yes","on")
    checks["production_environment"]=env.get("APP_ENV","").lower() in ("production","prod")
    try:
        url=urlsplit(env.get("PUBLIC_BASE_URL",""))
        checks["https_origin"]=url.scheme=="https" and bool(url.hostname) and not url.username and not url.password and url.path in ("","/") and not url.query and not url.fragment
    except ValueError: checks["https_origin"]=False
    checks["database_integrity"]=False
    checks["no_active_default_passwords"]=False
    checks["no_active_demo_shipments"]=False
    checks["active_system_admin"]=False
    if path.is_file():
        try:
            verify(path)
            checks["database_integrity"]=True
            with closing(readonly(path)) as c:
                checks["no_active_default_passwords"]=not any(known_default(row[0]) for row in c.execute("SELECT password_hash FROM users WHERE is_active=1"))
                checks["no_active_demo_shipments"]=not bool(c.execute("SELECT 1 FROM shipments WHERE is_demo=1 LIMIT 1").fetchone())
                checks["active_system_admin"]=bool(c.execute("SELECT 1 FROM users u JOIN user_access a ON a.user_id=u.id WHERE u.is_active=1 AND a.role='system_admin' AND a.global_scope=1 LIMIT 1").fetchone())
        except Exception: pass
    return {"ready":all(checks.values()),"checks":checks,"external_backup_and_https_must_be_verified_separately":True}

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database",default=os.environ.get("GHAZALA_DB_PATH",""))
    args=parser.parse_args()
    result=inspect(args.database,os.environ)
    print(json.dumps(result,indent=2))
    raise SystemExit(0 if result["ready"] else 1)
