# ScanLantern

External security scanning for small businesses and IT providers. See `PLAN.md` for the full product plan.

## Parts

- `src/` Next.js web app (marketing site, free quick check, dashboard)
- `worker/` scan worker (email, headers, naabu ports, testssl.sh, nuclei)
- `db/migrations/` SQL migrations, run by `scripts/migrate.ts`
- `src/app/api/mobile/v1/` what the iPhone app talks to. People log in with their own account, and get a token that only works there
- `docker/` Dockerfiles and the worker entrypoint that locks down outbound traffic

## Run locally

```bash
cp .env.example .env   # then fill in DATABASE_URL and APP_SECRET
npm install
npm run migrate
npm run dev
npm run worker
```

To check the phone API on a local server, run `npx tsx scripts/mobile-smoke.ts http://127.0.0.1:3000`. It makes a test account in your local database and removes it after.

## Deploy (srv1)

```bash
cd /docker/scanlantern && git pull && docker compose up -d --build
```

Traefik picks up the `web` container from its labels. Secrets live only in `/docker/scanlantern/.env` on the server.

## Kill switch

Pause all scans: `update app_settings set value = 'true' where key = 'scans_paused';`
