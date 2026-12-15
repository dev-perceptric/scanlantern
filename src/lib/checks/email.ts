import { promises as dns } from "node:dns";
import { EMAIL_ENTRIES } from "../fixes";
import type { FindingInput } from "../findings";

const SPF_PREFIX = "v=spf1";
const DMARC_PREFIX = "v=dmarc1";

type EmailKey = keyof typeof EMAIL_ENTRIES;

export interface EmailReport {
  readonly hasMx: boolean;
  readonly spf: readonly string[];
  readonly dmarc: string | undefined;
  readonly findings: readonly FindingInput[];
}

async function txt(name: string): Promise<readonly string[]> {
  try {
    return (await dns.resolveTxt(name)).map((parts) => parts.join(""));
  } catch {
    return [];
  }
}

async function hasMx(domain: string): Promise<boolean> {
  try {
    return Boolean((await dns.resolveMx(domain)).length);
  } catch {
    return false;
  }
}

function finding(key: EmailKey, evidence: string): FindingInput {
  const entry = EMAIL_ENTRIES[key];
  return {
    fingerprint: `email:${key}`,
    scanner: "email",
    severity: entry.severity,
    title: entry.title,
    summary: entry.summary,
    fix: entry.fix,
    evidence,
    refs: "refs" in entry ? entry.refs : [],
  };
}

/** The mechanism at the end of an SPF record decides how strict it is: "+all" lets anyone send. */
const SPF_ENDING_PROBLEM: Readonly<Record<string, EmailKey>> = { "+all": "spf_allow_all", all: "spf_allow_all", "?all": "spf_neutral" };

function spfFindings(spf: readonly string[]): readonly FindingInput[] {
  if (!spf.length) return [finding("spf_missing", "No TXT record starting with v=spf1 was found.")];
  if (spf.length > 1) return [finding("spf_multiple", spf.join("\n"))];
  const last = spf[0].trim().split(" ").filter(Boolean).at(-1)?.toLowerCase() ?? "";
  const problem = SPF_ENDING_PROBLEM[last];
  return problem ? [finding(problem, spf[0])] : [];
}

function dmarcFindings(dmarc: string | undefined): readonly FindingInput[] {
  if (!dmarc) return [finding("dmarc_missing", "No TXT record starting with v=DMARC1 was found at _dmarc.")];
  const tags = Object.fromEntries(
    dmarc.split(";").map((part) => part.trim().split("=").map((side) => side.trim().toLowerCase())).filter((pair) => pair.length > 1),
  );
  const policy = tags["p"];
  if (!policy) return [finding("dmarc_invalid", dmarc)];
  return policy === "none" ? [finding("dmarc_none", dmarc)] : [];
}

/** SPF and DMARC checks for a domain. Only meaningful on a root domain or a subdomain that sends mail. */
export async function checkEmail(domain: string): Promise<EmailReport> {
  const [mx, rootTxt, dmarcTxt] = await Promise.all([hasMx(domain), txt(domain), txt(`_dmarc.${domain}`)]);
  const spf = rootTxt.filter((record) => record.toLowerCase().startsWith(SPF_PREFIX));
  const dmarc = dmarcTxt.find((record) => record.toLowerCase().startsWith(DMARC_PREFIX));
  return { hasMx: mx, spf, dmarc, findings: [...spfFindings(spf), ...dmarcFindings(dmarc)] };
}
