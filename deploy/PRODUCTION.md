# Ghazala Transport - Production Deployment

This document is the production checklist for the current Python + SQLite deployment.

## 1. Persistent database is mandatory

Mount a persistent disk/volume and use:

```
GHAZALA_DB_PATH=/data/ghazala.sqlite3
GHZ_REQUIRE_PERSISTENT_DB=1
APP_ENV=production
```

Do not run production with the database inside the application checkout or another ephemeral filesystem.

## 2. Public URL

Set:

```
PUBLIC_BASE_URL=https://YOUR-PRODUCTION-DOMAIN
```

This value is used by public tracking links and QR codes. Use the final HTTPS origin with no trailing path.

## 3. Start command

With Docker, use the repository Dockerfile.

Without Docker:

```
python server.py --host 0.0.0.0 --port $PORT
```

## 4. Health check

Configure the provider health check as:

```
/api/healthz
```

Expected response:

```
{"ok":true,"service":"ghazala-transport","database":"ready"}
```

## 5. Required environment variables

Recommended production values:

```
APP_ENV=production
GHZ_REQUIRE_PERSISTENT_DB=1
GHAZALA_DB_PATH=/data/ghazala.sqlite3
PUBLIC_BASE_URL=https://YOUR-PRODUCTION-DOMAIN
```

Provider-supplied `PORT` should be left to the hosting platform.

Twilio/WhatsApp variables may remain empty until messaging is intentionally enabled.

## 6. Database backups

The repository includes:

```
python scripts/backup_db.py
```

By default it creates timestamped backups beside the database under:

```
/data/backups
```

and preserves all copies by default. Use encrypted off-server copies and test recovery; see [LOCAL-RELEASE.md](LOCAL-RELEASE.md).

Example:

```
python scripts/backup_db.py --output-dir /data/backups --keep 30
```

Schedule this outside the web process (provider cron/scheduled job or VPS cron). Before public exposure, run the read-only production preflight described in LOCAL-RELEASE.md.

## 7. Deployment verification

After every production deploy:

1. Open `/api/healthz`.
2. Log in to the Admin portal.
3. Confirm existing shipment count did not reset.
4. Create one test shipment.
5. Restart/redeploy the service.
6. Confirm the same shipment still exists.
7. Scan the shipment QR from a phone and confirm the HTTPS production tracking URL opens.
8. Test one multi-carton shipment and verify the master AWB plus individual carton barcodes.

## 8. Production security before launch

Before public launch:

- Replace any demo/default passwords still in use.
- Disable or remove test-only accounts that are not operationally required.
- Keep provider credentials only in environment variables.
- Use HTTPS only.
- Keep `GHZ_REQUIRE_PERSISTENT_DB=1`.
- Keep backups on persistent storage and periodically copy them off-server.

## 9. Release rule

Do not point the final APK or POS production build at the production service until the persistence restart test in section 7 has passed.
