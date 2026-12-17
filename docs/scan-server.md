# Plan: a separate scan server

Today every scan leaves from srv1 (149.56.19.140). That server also runs RiseLocale and the other apps. If a scanned company files an abuse report, or a blocklist adds our IP, those apps get hit too. A second server gives scans their own IP.

## What moves and what stays

| Stays on srv1 | Moves to the scan server (srv2) |
| --- | --- |
| web (scanlantern.com) | worker (Nuclei, naabu, Nmap, testssl, ZAP) |
| Postgres | OpenVAS stack (gvmd, ospd-openvas, feeds, redis, pg-gvm) |
| filescan and ClamAV | gvm-egress firewall |
| Traefik, email, Stripe | weekly OpenVAS feed cron |

Scan jobs already sit in Postgres as a queue. The worker picks them up from there, so moving it to another machine needs no code change. It only needs a safe path to the database.

## Server

- **Where:** OVH, Beauharnois (BHS), the same region as srv1. Short trips to the database.
- **Size:** 8 cores, 32 GB RAM, 200 GB disk. The worker is capped at 4 cores and 4 GB. OpenVAS uses about 8 GB with its feeds loaded. The rest is room for parallel scans.
- **Type:** an OVH dedicated server (Eco or Advance range) or a large VPS. A dedicated server can join a vRack, OVH's private network. A VPS cannot, so it would use WireGuard (below).
- **Cost:** check OVH's current price page before ordering. Pick monthly billing so it can be dropped.
- **OS:** Ubuntu 24.04, Docker, the same `ubuntu` user and SSH key setup as srv1.

## Database link

Use a WireGuard tunnel between srv1 and srv2. It works on any OVH product.

1. Install WireGuard on both servers. srv1 gets `10.77.0.1`, srv2 gets `10.77.0.2`. Open UDP 51820 on srv1 only to srv2's IP.
2. Publish Postgres on srv1 to the tunnel address only: `ports: ["10.77.0.1:5432:5432"]` on the `db` service.
3. Make a separate Postgres role `scanlantern_worker` with its own password. Grant it the tables the worker reads and writes. Never reuse the main password.
4. On srv2, set `DATABASE_URL=postgres://scanlantern_worker:...@10.77.0.1:5432/scanlantern`.
5. Set `REPORT_RENDER_URL=https://scanlantern.com` on srv2 so PDF reports render through the public site.

## Compose split

- Add `docker-compose.scanner.yml` with `worker` and the `openvas` profile services. srv2 runs only this file.
- srv1 keeps `docker-compose.yml` minus `worker` and the OpenVAS services after the switch.
- The weekly feed cron (`ops/scanlantern-openvas-feeds.cron`) moves to srv2.

## IP and abuse setup

1. In the OVH panel, set reverse DNS on srv2's IP to `scanner.scanlantern.com`. Add an A record for that name at Namecheap.
2. On srv1, set `SCANNER_IPS=<srv2 IP>` in `.env`. The /scanner page and `/scanner/ips.json` then list the new IP. Customers allowlist it.
3. On srv2, set `SERVER_IP=<srv2 IP>` and `BLOCKED_IPS=149.56.19.140` so scans can never target our own servers.
4. Point `abuse@scanlantern.com` at a real inbox. Reply to every report within a day, and pause the target if the sender did not ask for the scan.
5. Keep ownership checks on. Attack tests stay opt-in per verified target.

## Switch-over steps

1. Order srv2 and set up SSH, Docker and WireGuard.
2. Add an `OVH_SCAN_SSH_KEY` deploy secret and a second deploy step for srv2.
3. Start the worker on srv2 and let it share the queue with srv1 for a day. Watch the logs.
4. Email customers 7 days ahead with the new IP. Show both IPs on /scanner during that week.
5. Stop the worker and OpenVAS on srv1. Remove the old IP from `SCANNER_IPS`.
6. Run one scan of each type against a lab target and check the source IP.

## Rollback

Start the worker on srv1 again. Jobs wait in Postgres, so none are lost.
