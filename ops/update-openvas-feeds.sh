#!/usr/bin/env bash
# Pulls the newest Greenbone feed images (new vulnerability tests, Notus data, scan configs, report formats)
# and restarts those containers. gvmd and openvasd load the new data from the shared volumes on their own.
# Installed on srv1 as a weekly cron job: see ops/scanlantern-openvas-feeds.cron.
set -euo pipefail
cd "$(dirname "$0")/.."
FEEDS=(vulnerability-tests notus-data data-objects report-formats gpg-data)
echo "$(date -u +%FT%TZ) pulling ${FEEDS[*]}"
docker compose --profile openvas pull -q "${FEEDS[@]}" < /dev/null
docker compose --profile openvas up -d "${FEEDS[@]}" < /dev/null
docker image prune -f --filter "label=vendor=Greenbone AG" > /dev/null || true
echo "$(date -u +%FT%TZ) done"
