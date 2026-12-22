# Local release candidate — Ghazala Transport

This is a test branch based on staging-cloud, including its POS changes. Do not deploy to production or merge until acceptance passes. Existing servers and data are not modified. Use a fresh worktree and an isolated synthetic DB, never your real database.

## Windows validation

From a separate checkout, install requirements (Python 3.12+), ensure Node.js is installed, and use PowerShell:

```powershell
python -m pip install -r requirements.txt
$env:APP_ENV = "development"
$env:GHAZALA_DB_PATH = Join-Path (Get-Location) "work\ghazala.sqlite3"
python -c "import server;server.init_db()"
python -m unittest discover -s tests -p "test_backup_recovery.py" -v
python -m unittest discover -s tests -p "test_release_security.py" -v
python tests/test_baseline_regression.py
node tests/frontend_baseline_smoke.cjs
node tests/frontend_ops_cache_smoke.cjs
python server.py --host 127.0.0.1 --port 8005
```

Use only synthetic records for acceptance. Verify Admin, Jeddah and Jazan branch accounts, POS and customer portals separately, no cross-branch changes, dispatch and receipt, paid/unpaid, repeated actions, reports, Arabic/English and other supported portal languages, PDF/Excel, and restart persistence. On the physical POS test Arabic thermal print, QR/barcode scan, edit, individual and bulk dispatch, records/daily totals, reconnection and account password changes. Confirm customer APK sign-in/registration, tracking, create and print. No debug APK is a final signed release.

## Backup and recovery

Create a private directory with restricted OS permissions outside this checkout and all cloud sync directories. Store a separate secure copy of the key in an approved password vault or safe offline medium. Losing it makes encrypted copies unrecoverable.

```powershell
python scripts/backup_db.py --generate-key --key-file "C:\Private\ghazala.key"
python scripts/backup_db.py --database "$env:GHAZALA_DB_PATH" --output-dir "D:\GhazalaBackups" --key-file "C:\Private\ghazala.key"
# Replace the source with the actual backup filename. Target must not exist.
python scripts/backup_db.py --database "$env:GHAZALA_DB_PATH" --recover-from "D:\GhazalaBackups\ACTUAL.sqlite3.fernet" --recover-to "D:\GhazalaRecovery\test.sqlite3" --key-file "C:\Private\ghazala.key"
```

Create the listed directories first; use different actual paths if appropriate. Local verified backups are not proof of cloud upload. Copy encrypted backups to a separate physical disk or approved cloud storage; verify a downloaded copy by recovery into a new path. Configure Task Scheduler to run the backup command daily with an account that can read the DB and key and write the destination; monitor nonzero exit codes. Retention is opt-in; keep all by default. Never sync the live SQLite DB or key. Encryption currently supports snapshots up to 128 MiB; larger databases require an alternative streaming encrypted backup solution.

## Production gate

After domain/hosting, persistent volume and HTTPS are configured, initialize/migrate while isolated from public traffic. Disable or change known staging/demo credentials, remove reviewed demo records only and run:

```
python scripts/production_preflight.py --database /data/ghazala.sqlite3
```

A pass is not proof of HTTPS reachability or offsite backup: verify separately. Demo cleanup preserves shipments linked to customers/routes; review those individually rather than deleting operational history. WhatsApp and online gateway are optional until provider credentials, template approvals, and transaction/reconciliation tests are ready. Do not set secrets in GitHub source.
