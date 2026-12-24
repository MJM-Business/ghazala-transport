# Ghazala V1.0.0 — guarded local upgrade and production handoff

The local acceptance branch passed the agreed device and portal tests on 24 December 2026. This runbook does not deploy to the internet. GitHub is the code source; the operational database remains on the main PC.

## Before changing the original checkout

1. Identify the actual original checkout, branch, port, database path and Python executable. Run git status and git branch --show-current in the original checkout, not ghazala-v100-test. Resolve local edits without discarding them. Do not change the original server port.
2. Stop the original server and prevent writes from all clients during the maintenance window. Keep the test server separate.
3. From the updated test checkout, install requirements and run the new backup/migration rehearsal with the explicitly confirmed original database path. Create a private non-synced key folder and separate backup folder first. Restrict directory permissions. Use an existing recovery key if available; never overwrite it.

PowerShell example only (replace paths with confirmed actual paths):
    
    python -m pip install -r requirements.txt
    python scripts/backup_db.py --generate-key --key-file "C:\Private\ghazala.key"
    python scripts/upgrade_rehearsal.py --database "D:\CONFIRMED-ORIGINAL-PROJECT\work\ghazala.sqlite3" --output-dir "D:\GhazalaBackups" --key-file "C:\Private\ghazala.key"

The rehearsal creates an encrypted backup, verifies decryption into a temporary clone, runs database initialization/migrations twice on that clone, checks integrity and compares existing table contents (ignoring migration bookkeeping and additional columns). It stops with review_required when existing business data changes; review locally before continuing. It never replaces the original database. A pass cannot prove the correctness of every new business rule. Keep the verified encrypted file and separately secure a copy of the key. Do not transmit either into GitHub or chat.

4. Only after rehearsal passes and the original server remains stopped, fast-forward the original branch from its verified GitHub ref. Never use reset --hard, clean -fd, or restore a test DB over the original. Keep the existing database path and startup configuration. Restart the original server and verify /api/healthz, counts, original user logins, shipment/POD history, report totals, branch access, POS and customer records. If verification fails stop the server and follow backup recovery instructions, restoring into a separate new path first.

## Backup automation (Windows)

Schedule the following as a daily Task Scheduler task under the authorized server account, with the project Python executable and absolute script path; set the correct Start in folder. Run whether the user is logged in or not. Verify Last Run Result and backup timestamps. Do not schedule a demo cleanup.

    python scripts/backup_db.py --database "D:\CONFIRMED-ORIGINAL-PROJECT\work\ghazala.sqlite3" --output-dir "D:\GhazalaBackups" --key-file "C:\Private\ghazala.key"

For offsite storage use an approved separate physical disk or approved cloud destination for encrypted copies only. Recover a downloaded copy into a separate private path. Backup creation is not proof of offsite upload; the recovery key must remain separate, with a secure offline copy. No retention deletion by default. Backup size limit is 128 MiB until a different encryption architecture is implemented.

## Data cleanup and security

Review demo flags and linked business records using the Super Admin demo reset. Do not delete all business records. Retain a verified pre-cleanup backup and confirm no operational record is classified as demo. Existing reset safeguards deliberately preserve linked histories. Do not remove real user accounts; rotate default passwords locally before online launch. Never send passwords or recovery keys in chat.

## Hosting, HTTPS and verified production builds

See PRODUCTION.md. Obtain a persistent volume, approved hosting jurisdiction, final DNS hostname and HTTPS first. Test live restart persistence and offsite recovery before switching the applications. Keep development/test APKs and live data separate. The existing unsigned release build now requires an explicit final DNS hostname (no scheme/path, not the staging host); local-test mode cannot be used for release.

    gradle -p android-pos --no-daemon -PghazalaProductionHost=YOUR_FINAL_HOST :app:assembleRelease
    gradle -p android-customer --no-daemon -PghazalaProductionHost=YOUR_FINAL_HOST :app:assembleRelease

Use Android SDK zipalign and apksigner with a company-controlled, backed-up release keystore (never the ephemeral CI debug key). Sign the aligned unsigned APKs, verify with apksigner verify --verbose --print-certs, verify package identity and release build, then test both physical devices against the actual HTTPS host. For an existing installation signed with another key, arrange upgrade/migration explicitly rather than deleting local data. The customer download workflow exports debug artifacts only; it no longer automatically deletes/replaces customer-latest with a staging APK. Publish final signed APKs only after host and device acceptance.

## Deferred provider services

Real SMS/WhatsApp and online payment still require company-approved provider accounts, credentials, templates and callback/authentication/reconciliation tests. Keep them disabled/demo-only until deliberately commissioned. No external service is activated by this release.
