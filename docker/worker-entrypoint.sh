#!/bin/bash
# Locks down where the scanner can connect, then drops root and starts the worker.
# Scans may only reach the public internet: private ranges, cloud metadata and this server's own IP are blocked.
set -euo pipefail

DB_HOST="${DB_HOST:-db}"
DB_IP="$(getent hosts "$DB_HOST" | awk '{print $1}' | head -n1)"

iptables -F OUTPUT
iptables -A OUTPUT -o lo -j ACCEPT
iptables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
if [ -n "$DB_IP" ]; then
  iptables -A OUTPUT -d "$DB_IP" -p tcp --dport 5432 -j ACCEPT
fi
for net in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.168.0.0/16 198.18.0.0/15 224.0.0.0/4 240.0.0.0/4 ${SERVER_IP:-} ${BLOCKED_IPS:-}; do
  iptables -A OUTPUT -d "$net" -j REJECT
done

if ip6tables -L >/dev/null 2>&1; then
  ip6tables -F OUTPUT
  ip6tables -A OUTPUT -o lo -j ACCEPT
  ip6tables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
  for net in ::/128 ::ffff:0:0/96 fc00::/7 fe80::/10 ff00::/8; do
    ip6tables -A OUTPUT -d "$net" -j REJECT
  done
fi

echo "egress rules set (db at ${DB_IP:-none})"

# Fresh nuclei templates in the background; the image already has a copy.
setpriv --reuid=scanner --regid=scanner --init-groups --inh-caps=-all --bounding-set=-all \
  env HOME=/home/scanner nuclei -update-templates -silent -disable-update-check >/dev/null 2>&1 &

exec setpriv --reuid=scanner --regid=scanner --init-groups --inh-caps=-all --bounding-set=-all --no-new-privs \
  env HOME=/home/scanner "$@"
