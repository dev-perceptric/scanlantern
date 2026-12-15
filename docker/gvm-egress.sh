#!/bin/bash
# Network lock for OpenVAS. The ospd-openvas container shares this container's network, so these rules bind the scanner too.
# Scans may only reach the public internet, plus openvasd (port 80) inside the Greenbone network.
set -euo pipefail

SUBNET="$(ip -4 route | awk '/proto kernel/ {print $1}' | head -n1)"

iptables -F OUTPUT
iptables -A OUTPUT -o lo -j ACCEPT
iptables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
if [ -n "$SUBNET" ]; then
  iptables -A OUTPUT -d "$SUBNET" -p tcp --dport 80 -j ACCEPT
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

echo "openvas egress rules set (greenbone network ${SUBNET:-none})"
exec sleep infinity
