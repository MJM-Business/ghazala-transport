# Ghazala Transport - Staging Cloud

This branch is for cloud staging only. The locally tested baseline remains on `full-improvement-checklist`.

## Required staging settings

Set these in the cloud provider's environment-variable panel:

- `GHAZALA_DB_PATH=/data/ghazala.sqlite3`
- `PUBLIC_BASE_URL=https://<staging-host>`
- `PORT` is normally supplied by the provider.
- Twilio/WhatsApp variables stay empty until messaging tests are intentionally enabled.

## Persistent storage

Mount a persistent disk/volume at:

`/data`

Do not deploy staging with the SQLite database on an ephemeral filesystem. The app reads the database path from `GHAZALA_DB_PATH`.

## Start command

Without Docker:

`python server.py --host 0.0.0.0 --port $PORT`

With Docker, use the repository `Dockerfile`.

## Health check

Use:

`/api/healthz`

Expected healthy response:

`{"ok":true,"service":"ghazala-transport","database":"ready"}`

## Staging rules

1. Use a fresh staging database. Do not upload the live/local operational SQLite file unless a deliberate sanitized copy is required.
2. Keep staging credentials separate from production credentials.
3. Test Admin, Branch, Customer and POS flows over the public HTTPS staging URL.
4. Point the POS Android app to staging only during staging tests.
5. Verify public QR/tracking links through `PUBLIC_BASE_URL`.
6. Enable WhatsApp only after the core staging flow passes.
7. Production deployment happens only after staging passes.
