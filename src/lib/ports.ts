// Helpers for the port scan: reading Nmap's service results and the UDP requests the scan sends.

/** What Nmap learned about one open TCP port. */
export interface Service {
  readonly name: string;
  readonly tls: boolean;
  /** Product and version, such as "OpenSSH 8.9p1 Ubuntu 3ubuntu0.10". Empty when Nmap couldn't tell. */
  readonly version: string;
}

const FIELD_PORT = 0;
const FIELD_STATE = 1;
const FIELD_PROTOCOL = 2;
const FIELD_SERVICE = 4;
const FIELD_VERSION = 6;
const TLS_PREFIX = "ssl|";

// Splits Nmap's grepable port list at each ", " that starts a new port entry.
// Matches: the ", " before "80/open/tcp//http//nginx/". Rejects: the ", " inside "(Ubuntu, protocol 2.0)".
// https://regex101.com/r/Qm4cVb/1
const PORT_SPLIT = /, (?=\d+\/)/;

/** Reads `nmap -oG -` output into a map from port number to service. */
export function parseGrepable(text: string): ReadonlyMap<number, Service> {
  const list = text
    .split("\n")
    .flatMap((line) => line.split("\t"))
    .filter((part) => part.startsWith("Ports: "))
    .flatMap((part) => part.slice("Ports: ".length).split(PORT_SPLIT));
  const entries = list
    .map((entry) => entry.split("/"))
    .filter((fields) => fields[FIELD_STATE] === "open" && fields[FIELD_PROTOCOL] === "tcp")
    .map((fields): [number, Service] => {
      const raw = fields[FIELD_SERVICE] ?? "";
      const tls = raw.startsWith(TLS_PREFIX);
      return [Number(fields[FIELD_PORT]), { name: tls ? raw.slice(TLS_PREFIX.length) : raw, tls, version: (fields[FIELD_VERSION] ?? "").replaceAll("|", "/").trim() }];
    })
    .filter(([port]) => Number.isInteger(port) && port > 0);
  return new Map(entries);
}

/** One line of evidence about what runs on a port. */
export function describeService(service: Service | undefined): string {
  if (!service?.name) return "";
  const kind = service.tls ? `${service.name} over TLS` : service.name;
  return service.version ? `Service: ${kind}, ${service.version}.` : `Service: ${kind}.`;
}

// ---------- UDP ----------

const NTP_PADDING_BYTES = 47;
const NETBIOS_PAD = 30;
const NETBIOS_WILDCARD = `4b${"41".repeat(NETBIOS_PAD)}`; // with the "43" before it: "CK" then 30 "A"s, the encoded wildcard name "*"

/** The request sent to each UDP port, keyed by port. Hex bytes or plain text. */
export const UDP_PROBES: Readonly<Record<string, { readonly hex?: string; readonly text?: string }>> = {
  // Any byte makes chargen reply.
  "19": { hex: "01" },
  // DNS lookup of example.com with "recursion desired" set, to spot open resolvers.
  "53": { hex: ["534c", "0100", "0001", "0000", "0000", "0000", "076578616d706c6503636f6d00", "0001", "0001"].join("") },
  // TFTP read request for a file that doesn't exist. A real server replies with an error packet.
  "69": { hex: ["0001", Buffer.from("scanlantern-probe").toString("hex"), "00", Buffer.from("octet").toString("hex"), "00"].join("") },
  // RPC portmapper DUMP call: xid, call, RPC v2, program 100000 v2, procedure 4, empty credentials.
  "111": { hex: ["534c0001", "00000000", "00000002", "000186a0", "00000002", "00000004", "00000000", "00000000", "00000000", "00000000"].join("") },
  // NTP client request (version 4, client mode).
  "123": { hex: `e3${"00".repeat(NTP_PADDING_BYTES)}` },
  // NetBIOS node status request for the wildcard name.
  "137": { hex: ["534c", "0000", "0001", "0000", "0000", "0000", "2043", NETBIOS_WILDCARD, "00", "0021", "0001"].join("") },
  // SNMP v2c get of the device description (1.3.6.1.2.1.1.1.0) with the community name "public".
  "161": { hex: ["3026", "020101", "04067075626c6963", "a019", "020101", "020100", "020100", "300e", "300c", "06082b06010201010100", "0500"].join("") },
  // CLDAP search for the directory's root entry, asking for objectClass.
  "389": { hex: ["3025", "020101", "6320", "0400", "0a0100", "0a0100", "020100", "020100", "010100", "870b6f626a656374636c617373", "3000"].join("") },
  // IPMI "get channel authentication capabilities" over RMCP.
  "623": { hex: "0600ff07000000000000000000092018c88100388e04b5" },
  // OpenVPN client hello (hard reset) with an 8-byte session id.
  "1194": { hex: ["38", "534c616e7465726e", "00", "00000000"].join("") },
  // SQL Server Browser request for its instance list.
  "1434": { hex: "02" },
  // SSDP search for every device.
  "1900": { text: 'M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: ssdp:all\r\n\r\n' },
  // mDNS question for the list of services.
  "5353": { hex: "000000000001000000000000095f7365727669636573075f646e732d7364045f756470056c6f63616c00000c0001" },
  // Memcached "stats" over UDP, after the 8-byte UDP frame header.
  "11211": { hex: ["0001", "0000", "0001", "0000", Buffer.from("stats\r\n").toString("hex")].join("") },
};

export const UDP_PORTS: readonly number[] = Object.keys(UDP_PROBES).map(Number);

export function probeBytes(port: number): Buffer {
  const probe = UDP_PROBES[String(port)];
  if (probe?.text) return Buffer.from(probe.text, "latin1");
  return Buffer.from(probe?.hex ?? "", "hex");
}

const DNS_HEADER_BYTES = 12;
const DNS_FLAGS_LOW = 3;
const DNS_FLAGS_HIGH = 2;
const DNS_ANSWERS = 6;
const DNS_QR_BIT = 0x80;
const DNS_RA_BIT = 0x80;
const DNS_RCODE_MASK = 0x0f;

/** True when a DNS reply gave a real answer for a name the server doesn't own, with recursion available. */
export function isOpenResolver(reply: Buffer): boolean {
  if (reply.length < DNS_HEADER_BYTES) return false;
  const isReply = (reply[DNS_FLAGS_HIGH] & DNS_QR_BIT) !== 0;
  const recursion = (reply[DNS_FLAGS_LOW] & DNS_RA_BIT) !== 0;
  const ok = (reply[DNS_FLAGS_LOW] & DNS_RCODE_MASK) === 0;
  return isReply && recursion && ok && reply.readUInt16BE(DNS_ANSWERS) > 0;
}
