# ScanLantern

External security scanning for small businesses and IT providers. See `PLAN.md` for the full product plan.

## Parts

- `src/` Next.js web app (marketing site, free quick check, dashboard)
- `worker/` scan worker (email, headers, naabu ports, testssl.sh, nuclei)
- `db/migrations/` SQL migrations, run by `scripts/migrate.ts`
- `docker/` Dockerfiles and the worker entrypoint that locks down outbound traffic

## Run locally

```bash
cp .env.example .env   # then fill in DATABASE_URL and APP_SECRET
npm install
npm run migrate
npm run dev
npm run worker
```

## Deploy (srv1)

```bash
cd /docker/scanlantern && git pull && docker compose up -d --build
```

Traefik picks up the `web` container from its labels. Secrets live only in `/docker/scanlantern/.env` on the server.

## Kill switch

Pause all scans: `update app_settings set value = 'true' where key = 'scans_paused';`
