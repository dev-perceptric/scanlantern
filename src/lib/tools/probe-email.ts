import { promises as dns } from "node:dns";
import { safeGet } from "../checks/http";

const POLICY_TIMEOUT_MS = 8_000;
const POLICY_MAX_BYTES = 16_384;
const HTTP_OK = 200;

/** Selectors the big mail services use. DKIM keys live at <selector>._domainkey.<domain> and can't be listed, so we try these. */
export const DKIM_SELECTORS = [
  "default", "google", "selector1", "selector2", "k1", "k2", "k3", "s1", "s2", "dkim", "mail", "smtp", "mx",
  "zoho", "zmail", "fm1", "fm2", "fm3", "protonmail", "protonmail2", "protonmail3", "mandrill", "mxvault",
  "resend", "everlytickey1", "everlytickey2", "pm", "sig1", "key1", "key2", "amazonses", "turbo-smtp",
] as const;

export interface MxHost {
  readonly host: string;
  readonly priority: number;
}

export interface EmailProbe {
  readonly mx: readonly MxHost[];
  readonly dkim: readonly string[];
  readonly mtaSts: { readonly record: string | undefined; readonly mode: string | undefined };
  readonly tlsRpt: string | undefined;
}

async function txt(name: string): Promise<readonly string[]> {
  try {
    return (await dns.resolveTxt(name)).map((parts) => parts.join(""));
  } catch {
    return [];
  }
}

async function mxHosts(domain: string): Promise<readonly MxHost[]> {
  try {
    return (await dns.resolveMx(domain)).map((record) => ({ host: record.exchange, priority: record.priority })).sort((a, b) => a.priority - b.priority);
  } catch {
    return [];
  }
}

const startsWith = (records: readonly string[], prefix: string): string | undefined =>
  records.find((record) => record.toLowerCase().replaceAll(" ", "").startsWith(prefix));

/** A DKIM key record has "p=" with a key, or starts with v=DKIM1. An empty p= means the key was revoked. */
export const isDkimRecord = (record: string): boolean => {
  const flat = record.replaceAll(" ", "").toLowerCase();
  return flat.startsWith("v=dkim1") || (flat.includes("p=") && !flat.includes("p=;") && !flat.endsWith("p="));
};

async function dkimSelectors(domain: string): Promise<readonly string[]> {
  const found = await Promise.all(DKIM_SELECTORS.map(async (selector) => (await txt(`${selector}._domainkey.${domain}`)).some(isDkimRecord)));
  return DKIM_SELECTORS.filter((_, index) => found[index]);
}

/** Reads "mode: enforce" from an MTA-STS policy file. */
export function policyMode(policy: string): string | undefined {
  const line = policy.split("\n").map((row) => row.trim().toLowerCase()).find((row) => row.startsWith("mode:"));
  return line?.slice("mode:".length).trim() || undefined;
}

async function mtaSts(domain: string): Promise<EmailProbe["mtaSts"]> {
  const record = startsWith(await txt(`_mta-sts.${domain}`), "v=stsv1");
  if (!record) return { record: undefined, mode: undefined };
  try {
    const res = await safeGet(`https://mta-sts.${domain}/.well-known/mta-sts.txt`, { timeoutMs: POLICY_TIMEOUT_MS, maxBytes: POLICY_MAX_BYTES });
    return { record, mode: res.status === HTTP_OK ? policyMode(res.body) : undefined };
  } catch {
    return { record, mode: undefined };
  }
}

/** Looks up MX, common DKIM selectors, MTA-STS and TLS reporting. DNS lookups and at most one page load. */
export async function probeEmail(domain: string): Promise<EmailProbe> {
  const [mx, dkim, sts, rpt] = await Promise.all([mxHosts(domain), dkimSelectors(domain), mtaSts(domain), txt(`_smtp._tls.${domain}`)]);
  return { mx, dkim, mtaSts: sts, tlsRpt: startsWith(rpt, "v=tlsrptv1") };
}
