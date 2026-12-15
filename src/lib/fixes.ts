// Plain-English text and fix steps for the most common findings.
import type { Fix, Severity } from "./findings";

type Entry = { severity: Severity; title: string; summary: string; fix: Fix; refs?: string[] };

// ---------- Ports ----------

const FIREWALL_STEPS = [
  "Decide who really needs to reach this service. Usually it's only your own servers or your office.",
  "Block the port in your firewall or cloud security group for everyone else.",
  "If people need remote access, put the service behind a VPN instead of opening it to the internet.",
  "Click Rescan this to confirm the port is closed.",
];
const FIREWALL_BY: Record<string, string[]> = {
  "Ubuntu (ufw)": ["sudo ufw deny PORT/PROTO", "Or allow only your IP: sudo ufw allow from YOUR.IP.ADDRESS to any port PORT proto PROTO", "sudo ufw status"],
  "AWS": ["Open EC2 → Security Groups → your server's group.", "Edit inbound rules and remove the rule for port PORT, or limit its source to your own IP."],
  "Docker": ["In docker-compose.yml, change \"PORT:PORT\" to \"127.0.0.1:PORT:PORT\" so the port is only open on the server itself.", "Run docker compose up -d."],
};

export type Protocol = "tcp" | "udp";

function firewallFix(port: number, protocol: Protocol = "tcp"): Fix {
  const fill = (step: string): string => step.replaceAll("PORT", String(port)).replaceAll("PROTO", protocol);
  const by = Object.fromEntries(Object.entries(FIREWALL_BY).map(([setup, steps]) => [setup, steps.map(fill)]));
  return { steps: FIREWALL_STEPS, by };
}

const RISKY_PORTS: Readonly<Record<string, { readonly name: string; readonly severity: Severity; readonly why: string }>> = {
  "21": { name: "FTP", severity: "medium", why: "FTP sends passwords and files without encryption, so anyone on the network path can read them." },
  "23": { name: "Telnet", severity: "high", why: "Telnet sends logins in plain text and is a common target for automated attacks." },
  "135": { name: "Windows RPC", severity: "high", why: "Windows RPC should never be open to the internet. It has a long history of serious flaws." },
  "139": { name: "NetBIOS/SMB", severity: "high", why: "Windows file sharing open to the internet is a common way ransomware gets in." },
  "445": { name: "SMB (Windows file sharing)", severity: "critical", why: "Windows file sharing open to the internet is a common way ransomware gets in (for example WannaCry)." },
  "1433": { name: "Microsoft SQL Server", severity: "high", why: "Databases open to the internet get hit by password guessing and known flaws within hours." },
  "1521": { name: "Oracle database", severity: "high", why: "Databases open to the internet get hit by password guessing and known flaws within hours." },
  "2375": { name: "Docker API (no encryption)", severity: "critical", why: "An open Docker API lets anyone run programs on your server with full control." },
  "2376": { name: "Docker API", severity: "high", why: "The Docker API gives full control of the server. It should only be reachable from trusted machines." },
  "2379": { name: "etcd", severity: "high", why: "etcd often stores passwords and cluster secrets. It should never be public." },
  "3306": { name: "MySQL", severity: "high", why: "Databases open to the internet get hit by password guessing and known flaws within hours." },
  "3389": { name: "Remote Desktop (RDP)", severity: "high", why: "Remote Desktop open to the internet is one of the most common ways attackers break in." },
  "5432": { name: "PostgreSQL", severity: "high", why: "Databases open to the internet get hit by password guessing and known flaws within hours." },
  "5601": { name: "Kibana", severity: "medium", why: "Kibana dashboards can expose your logs and data if they're reachable from the internet." },
  "5900": { name: "VNC remote desktop", severity: "high", why: "VNC often uses weak passwords and gives full control of the screen." },
  "6379": { name: "Redis", severity: "critical", why: "Redis often has no password by default. Attackers use open Redis servers to take over machines." },
  "9200": { name: "Elasticsearch", severity: "high", why: "Open Elasticsearch servers are a top cause of large data leaks." },
  "10250": { name: "Kubernetes kubelet", severity: "high", why: "An open kubelet can let attackers run programs inside your cluster." },
  "11211": { name: "Memcached", severity: "high", why: "Open Memcached can leak cached data and be abused to attack other sites." },
  "27017": { name: "MongoDB", severity: "critical", why: "Open MongoDB servers are a top cause of large data leaks and ransom attacks." },
};

const COMMON_PORTS: Readonly<Record<string, string>> = {
  "22": "SSH", "25": "SMTP (email)", "53": "DNS", "80": "HTTP (website)", "110": "POP3 (email)", "143": "IMAP (email)",
  "443": "HTTPS (website)", "465": "SMTPS (email)", "587": "SMTP submission (email)", "993": "IMAPS (email)", "995": "POP3S (email)",
  "8080": "HTTP alternate", "8443": "HTTPS alternate",
};

/** Nmap service names for the risky services above, so a database moved to an odd port is still flagged. */
const RISKY_SERVICES: Readonly<Record<string, string>> = {
  ftp: "21", telnet: "23", msrpc: "135", "netbios-ssn": "139", "microsoft-ds": "445", "ms-sql-s": "1433", "oracle-tns": "1521",
  docker: "2375", etcd: "2379", mysql: "3306", "ms-wbt-server": "3389", postgresql: "5432", vnc: "5900", redis: "6379",
  memcached: "11211", mongodb: "27017", mongod: "27017",
};

const SSH_PORT = 22;

/** Text for an open TCP port. The service name from Nmap, when known, catches risky services on unusual ports. */
export function portEntry(port: number, service = ""): Entry {
  const risky = RISKY_PORTS[String(port)] ?? RISKY_PORTS[RISKY_SERVICES[service] ?? ""];
  if (risky) {
    return {
      severity: risky.severity,
      title: `${risky.name} is open to the whole internet (port ${port})`,
      summary: risky.why,
      fix: firewallFix(port),
    };
  }
  if (port === SSH_PORT || service === "ssh") {
    return {
      severity: "low",
      title: `SSH is open to the internet (port ${port})`,
      summary: "SSH is normal for managing servers, but bots try to guess passwords all day. It's safe if password logins are turned off.",
      fix: {
        steps: [
          "Make sure you log in with SSH keys, not passwords.",
          "In /etc/ssh/sshd_config set PasswordAuthentication no and PermitRootLogin no.",
          "Restart SSH: sudo systemctl restart ssh",
          "Optional: limit port 22 to your own IP in the firewall, or install fail2ban.",
        ],
      },
    };
  }
  const name = COMMON_PORTS[String(port)];
  const label = name ?? service;
  return {
    severity: "info",
    title: label ? `Port ${port} is open (${label})` : `Port ${port} is open`,
    summary: name
      ? "This is a normal service. It's listed so you know everything that's reachable from the internet."
      : "Something on this server answers on this port. If you don't know what it is, find out and close it if it's not needed.",
    fix: name ? { steps: ["Nothing to do if you expect this service to be public."] } : firewallFix(port),
  };
}

/** UDP services the scan sends a real request to. Only services that answer are reported. */
export const UDP_SERVICES: Readonly<Record<string, { readonly name: string; readonly severity: Severity; readonly why: string }>> = {
  "19": { name: "Chargen", severity: "high", why: "Chargen is an old test service that attackers use to flood other sites with traffic. Nothing needs it today." },
  "53": { name: "DNS", severity: "info", why: "This server answers DNS questions. That's normal if it's your DNS server." },
  "69": { name: "TFTP", severity: "medium", why: "TFTP has no passwords at all. Anyone who can reach it can read files, and sometimes write them." },
  "111": { name: "RPC portmapper", severity: "medium", why: "The portmapper tells anyone which internal services run on the server, and can be used to flood other sites." },
  "123": { name: "NTP (time)", severity: "low", why: "Public time servers are fine, but most servers don't need to answer time requests from the whole internet." },
  "137": { name: "NetBIOS name service", severity: "medium", why: "NetBIOS leaks the computer's name, domain and users. It's a Windows network service that shouldn't face the internet." },
  "161": { name: "SNMP with the default 'public' password", severity: "high", why: "SNMP answered with the default community name 'public'. Anyone can read details about this device, and sometimes change its settings." },
  "389": { name: "CLDAP (Active Directory)", severity: "high", why: "Open CLDAP leaks directory details and is one of the biggest sources of traffic floods against other sites." },
  "623": { name: "IPMI (server management)", severity: "high", why: "IPMI gives low-level control of the server hardware. It has known flaws that leak password hashes." },
  "1194": { name: "OpenVPN", severity: "info", why: "This is a VPN. That's normal if you run one." },
  "1434": { name: "SQL Server Browser", severity: "medium", why: "This tells anyone which SQL Server databases run on the machine and on which ports." },
  "1900": { name: "SSDP (UPnP)", severity: "medium", why: "SSDP is for home and office networks. Open to the internet, it leaks device details and is used to flood other sites." },
  "5353": { name: "mDNS", severity: "medium", why: "mDNS is meant for the local network. Open to the internet, it leaks device names and services." },
  "11211": { name: "Memcached (UDP)", severity: "critical", why: "Memcached over UDP can leak cached data and was used for the largest traffic floods ever recorded." },
};

const OPEN_RESOLVER: Entry = {
  severity: "high",
  title: "Your DNS server answers questions for anyone (open resolver)",
  summary: "Anyone on the internet can use this server to look up any name. Attackers use open resolvers to flood other sites with traffic, and your server gets blamed.",
  fix: {
    steps: [
      "Turn off recursion for outside users, or limit it to your own networks.",
      "If the server only needs to answer for your own domains, turn recursion off completely.",
      "Click Rescan this to confirm.",
    ],
    by: {
      BIND: ["In named.conf options add: recursion no; or allow-recursion { your-networks; };", "sudo systemctl reload named"],
      Unbound: ["In unbound.conf set access-control: 0.0.0.0/0 refuse and allow only your own networks.", "sudo systemctl restart unbound"],
      "Windows DNS": ["DNS Manager → server Properties → Advanced → tick Disable recursion."],
    },
  },
};

/** Text for a UDP service that answered. openResolver is set when a DNS server answered a lookup for a name it doesn't own. */
export function udpEntry(port: number, openResolver = false): Entry {
  if (openResolver) return OPEN_RESOLVER;
  const known = UDP_SERVICES[String(port)];
  const name = known?.name ?? "Unknown service";
  const normal = known?.severity === "info";
  return {
    severity: known?.severity ?? "low",
    title: normal ? `UDP port ${port} is open (${name})` : `${name} is open to the whole internet (UDP port ${port})`,
    summary: known?.why ?? "Something on this server answers on this UDP port.",
    fix: normal ? { steps: ["Nothing to do if you expect this service to be public."] } : firewallFix(port, "udp"),
  };
}

// ---------- Website headers ----------

export const HEADER_ENTRIES = {
  no_https: {
    severity: "high",
    title: "Your website doesn't work over HTTPS",
    summary: "Without HTTPS, anyone on the same Wi-Fi or network can read or change what visitors send and see, including passwords.",
    fix: {
      steps: [
        "Get a free certificate from Let's Encrypt, or turn on HTTPS at your host or CDN (Cloudflare, Netlify, Vercel and most hosts do it in one click).",
        "Redirect every http:// address to https://.",
        "Click Rescan this to confirm.",
      ],
    },
  },
  no_redirect: {
    severity: "medium",
    title: "HTTP doesn't send visitors to HTTPS",
    summary: "People who type your address without https:// stay on the unencrypted version of your site.",
    fix: {
      steps: ["Set up a permanent (301) redirect from http:// to https:// for every page."],
      by: {
        Nginx: ["In the port 80 server block add: return 301 https://$host$request_uri;", "sudo nginx -t && sudo systemctl reload nginx"],
        Apache: ["Add to the port 80 VirtualHost: Redirect permanent / https://your-domain/", "sudo systemctl reload apache2"],
        Cloudflare: ["SSL/TLS → Edge Certificates → turn on Always Use HTTPS."],
      },
    },
  },
  hsts: {
    severity: "low",
    title: "Browsers aren't told to always use HTTPS (HSTS missing)",
    summary: "Without the Strict-Transport-Security header, a visitor's first visit can be pushed onto an unencrypted connection by an attacker.",
    fix: {
      steps: ["Add this response header to your site: Strict-Transport-Security: max-age=31536000; includeSubDomains", "Only add it once every subdomain works over HTTPS."],
      by: {
        Nginx: ['add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;'],
        Apache: ['Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"'],
        Cloudflare: ["SSL/TLS → Edge Certificates → HTTP Strict Transport Security (HSTS) → Enable."],
      },
    },
    refs: ["https://developer.mozilla.org/docs/Web/HTTP/Headers/Strict-Transport-Security"],
  },
  csp: {
    severity: "low",
    title: "No Content Security Policy",
    summary: "A Content Security Policy limits which scripts can run on your pages. It's one of the best defenses against cross-site scripting attacks.",
    fix: {
      steps: [
        "Start with a report-only policy so nothing breaks: Content-Security-Policy-Report-Only: default-src 'self'",
        "Check your browser console for blocked items and add the sources you trust.",
        "Switch to the real Content-Security-Policy header once it's clean.",
      ],
    },
    refs: ["https://developer.mozilla.org/docs/Web/HTTP/CSP"],
  },
  nosniff: {
    severity: "low",
    title: "X-Content-Type-Options header missing",
    summary: "Without it, some browsers guess file types, which attackers can abuse to run scripts.",
    fix: {
      steps: ["Add this response header: X-Content-Type-Options: nosniff"],
      by: { Nginx: ['add_header X-Content-Type-Options "nosniff" always;'], Apache: ['Header always set X-Content-Type-Options "nosniff"'] },
    },
  },
  framing: {
    severity: "low",
    title: "Your pages can be shown inside other websites (clickjacking)",
    summary: "Another site could load your page in a hidden frame and trick visitors into clicking buttons they can't see.",
    fix: {
      steps: ["Add this response header: X-Frame-Options: DENY (or SAMEORIGIN if you frame your own pages)", "Or add frame-ancestors 'self' to your Content Security Policy."],
      by: { Nginx: ['add_header X-Frame-Options "DENY" always;'], Apache: ['Header always set X-Frame-Options "DENY"'] },
    },
  },
  server_version: {
    severity: "low",
    title: "Your web server shows its exact version",
    summary: "Showing the version number tells attackers which known flaws to try.",
    fix: {
      steps: ["Hide the version in the Server header."],
      by: { Nginx: ["In nginx.conf (http block) add: server_tokens off;", "sudo nginx -t && sudo systemctl reload nginx"], Apache: ["Set ServerTokens Prod and ServerSignature Off", "sudo systemctl reload apache2"] },
    },
  },
  powered_by: {
    severity: "low",
    title: "Your site shows what it's built with (X-Powered-By)",
    summary: "This header tells attackers your framework and often its version, which helps them pick attacks.",
    fix: {
      steps: ["Remove the X-Powered-By response header."],
      by: { PHP: ["In php.ini set expose_php = Off"], "Express (Node.js)": ["app.disable('x-powered-by')"], Nginx: ["proxy_hide_header X-Powered-By;"] },
    },
  },
} satisfies Record<string, Entry>;

// ---------- Email ----------

export const EMAIL_ENTRIES = {
  spf_missing: {
    severity: "medium",
    title: "No SPF record: anyone can send email pretending to be you",
    summary: "SPF lists the servers allowed to send email for your domain. Without it, scammers can send fake emails from your address more easily.",
    fix: {
      steps: [
        "List every service that sends email for you (Google Workspace, Microsoft 365, your newsletter tool, and so on).",
        "Add one TXT record at your domain root, for example: v=spf1 include:_spf.google.com ~all",
        "If this domain never sends email, use: v=spf1 -all",
      ],
    },
    refs: ["https://www.cloudflare.com/learning/dns/dns-records/dns-spf-record/"],
  },
  spf_multiple: {
    severity: "medium",
    title: "More than one SPF record",
    summary: "Email servers treat a domain with two SPF records as broken, so your real emails can land in spam.",
    fix: { steps: ["Merge all SPF records into one TXT record that starts with v=spf1 and includes every sender."] },
  },
  spf_allow_all: {
    severity: "high",
    title: "Your SPF record lets any server send as you (+all)",
    summary: "Ending SPF with +all tells the world every server is allowed to send your email, which makes spoofing easy.",
    fix: { steps: ["Change the end of your SPF record from +all to ~all or -all."] },
  },
  spf_neutral: {
    severity: "low",
    title: "Your SPF record doesn't block fake senders (?all)",
    summary: "Ending SPF with ?all means email providers get no advice about fake senders.",
    fix: { steps: ["Change the end of your SPF record to ~all (softfail) or -all (fail)."] },
  },
  dmarc_missing: {
    severity: "medium",
    title: "No DMARC record: fake emails from your domain aren't blocked",
    summary: "DMARC tells email providers what to do with messages that fail SPF and DKIM checks. Without it, spoofed emails often reach inboxes.",
    fix: {
      steps: [
        "Add a TXT record named _dmarc with: v=DMARC1; p=none; rua=mailto:dmarc@YOUR-DOMAIN",
        "Watch the reports for 2–4 weeks to confirm your real senders pass.",
        "Then change p=none to p=quarantine, and later to p=reject.",
      ],
    },
    refs: ["https://dmarc.org/overview/"],
  },
  dmarc_none: {
    severity: "low",
    title: "DMARC is set to monitor only (p=none)",
    summary: "Your DMARC record collects reports but doesn't tell providers to block fake emails yet.",
    fix: { steps: ["Once your reports show your real senders pass, change p=none to p=quarantine, then to p=reject."] },
  },
  dmarc_invalid: {
    severity: "medium",
    title: "Your DMARC record has a mistake",
    summary: "Email providers ignore a DMARC record they can't read, so it gives no protection.",
    fix: { steps: ["Make sure the _dmarc TXT record starts with v=DMARC1; and has a p= value (none, quarantine or reject)."] },
  },
} satisfies Record<string, Entry>;

// ---------- SSL/TLS (testssl.sh ids) ----------

const TLS_UPGRADE: Fix = {
  steps: ["Turn off the old protocol and allow only TLS 1.2 and TLS 1.3.", "Click Rescan this to confirm."],
  by: {
    Nginx: ["ssl_protocols TLSv1.2 TLSv1.3;", "sudo nginx -t && sudo systemctl reload nginx"],
    Apache: ["SSLProtocol -all +TLSv1.2 +TLSv1.3", "sudo systemctl reload apache2"],
    Cloudflare: ["SSL/TLS → Edge Certificates → Minimum TLS Version → TLS 1.2."],
  },
};

const CERT_RENEW: Fix = {
  steps: [
    "Renew the certificate now. With Let's Encrypt: sudo certbot renew",
    "Set up automatic renewal so it never lapses again (certbot installs a timer for this).",
    "Restart or reload your web server so it uses the new certificate.",
  ],
};

export const SSL_ENTRIES: Record<string, Entry> = {
  SSLv2: { severity: "critical", title: "Very old SSL 2 encryption is turned on", summary: "SSL 2 is broken and can let attackers read encrypted traffic.", fix: TLS_UPGRADE },
  SSLv3: { severity: "high", title: "Old SSL 3 encryption is turned on", summary: "SSL 3 is broken (POODLE attack) and lets attackers read parts of encrypted traffic.", fix: TLS_UPGRADE },
  TLS1: { severity: "medium", title: "Outdated TLS 1.0 is turned on", summary: "TLS 1.0 has known weaknesses and is no longer allowed by PCI DSS or modern browsers.", fix: TLS_UPGRADE },
  TLS1_1: { severity: "medium", title: "Outdated TLS 1.1 is turned on", summary: "TLS 1.1 is retired by all major browsers and fails most compliance checks.", fix: TLS_UPGRADE },
  cert_expirationStatus: { severity: "high", title: "Your SSL certificate is expired or about to expire", summary: "When the certificate expires, browsers show a big warning and most visitors leave.", fix: CERT_RENEW },
  cert_notAfter: { severity: "high", title: "Your SSL certificate is expired or about to expire", summary: "When the certificate expires, browsers show a big warning and most visitors leave.", fix: CERT_RENEW },
  cert_chain_of_trust: { severity: "high", title: "Browsers don't fully trust your SSL certificate", summary: "The certificate chain is broken or self-signed, so visitors may see a security warning.", fix: { steps: ["Install the full certificate chain your provider gives you (often called fullchain.pem).", "Use a certificate from a trusted provider such as Let's Encrypt."] } },
  cert_trust: { severity: "high", title: "Your SSL certificate doesn't match this domain", summary: "The certificate was issued for a different name, so browsers show a warning.", fix: { steps: ["Get a certificate that covers this exact domain name (or a wildcard for its parent).", "Install it and reload your web server."] } },
  HSTS: { ...HEADER_ENTRIES.hsts },
  BREACH: { severity: "low", title: "Possible BREACH weakness (HTTP compression)", summary: "Compressed pages that include secrets can, in rare cases, leak those secrets to an attacker who can watch traffic.", fix: { steps: ["Usually low risk. If pages contain secret tokens, turn off compression for those pages or add random padding to them."] } },
  LUCKY13: { severity: "low", title: "Possible Lucky13 weakness (old CBC ciphers)", summary: "Old CBC-mode ciphers have a timing weakness. Modern setups prefer GCM or ChaCha20 ciphers.", fix: { steps: ["Prefer modern ciphers (AES-GCM, ChaCha20) and remove CBC ciphers if your visitors' browsers allow it."] } },
  SWEET32: { severity: "medium", title: "Weak 3DES encryption is allowed (Sweet32)", summary: "3DES uses small blocks that can leak data over long connections.", fix: { steps: ["Remove 3DES (DES-CBC3) ciphers from your server's cipher list."] } },
  RC4: { severity: "high", title: "Broken RC4 encryption is allowed", summary: "RC4 is broken and banned by modern standards.", fix: { steps: ["Remove all RC4 ciphers from your server's cipher list."] } },
  POODLE_SSL: { severity: "high", title: "Vulnerable to POODLE (SSL 3)", summary: "Attackers can read parts of encrypted traffic through SSL 3.", fix: TLS_UPGRADE },
  heartbleed: { severity: "critical", title: "Vulnerable to Heartbleed", summary: "Heartbleed lets attackers read your server's memory, including passwords and private keys.", fix: { steps: ["Update OpenSSL on the server right away and restart every service that uses it.", "Replace your SSL certificate and private key, since they may have leaked.", "Reset passwords that may have been in memory."] } },
  ROBOT: { severity: "high", title: "Vulnerable to ROBOT", summary: "An old RSA encryption flaw that can let attackers decrypt traffic.", fix: { steps: ["Update your server or load balancer software.", "Turn off ciphers that use RSA key exchange (TLS_RSA_*)."] } },
};

export function sslEntry(id: string, testsslSeverity: string, finding: string): Entry {
  const known = SSL_ENTRIES[id];
  const sev = mapTestsslSeverity(testsslSeverity);
  if (known) {
    // Certificate expiry: testssl tells us how bad it is
    if (id.startsWith("cert_expiration") || id === "cert_notAfter") return { ...known, severity: sev === "info" ? "medium" : sev };
    return known;
  }
  return {
    severity: sev,
    title: `SSL/TLS issue: ${id.replaceAll("_", " ")}`,
    summary: finding,
    fix: { steps: ["Update your web server's SSL/TLS settings to a modern profile, such as Mozilla's \"Intermediate\" setup.", "Then click Rescan this."] },
    refs: ["https://ssl-config.mozilla.org/"],
  };
}

const TESTSSL_SEVERITY: Readonly<Record<string, Severity>> = {
  CRITICAL: "critical", HIGH: "high", MEDIUM: "medium", LOW: "low",
};

export function mapTestsslSeverity(level: string): Severity {
  return TESTSSL_SEVERITY[level.toUpperCase()] ?? "info";
}

// ---------- Nuclei fallback ----------

const MAX_FIX_STEPS = 8;

export function nucleiFix(remediation: string | undefined): Fix {
  const steps = (remediation ?? "").split("\n").map((line) => line.trim()).filter(Boolean).slice(0, MAX_FIX_STEPS);
  if (steps.length) return { steps };
  return {
    steps: [
      "Update the software named in this finding to its latest version.",
      "If it's an exposed page or file, remove it or block public access to it.",
      "Click Rescan this to confirm it's gone.",
    ],
  };
}
