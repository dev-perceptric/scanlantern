// Turns an OWASP ZAP "traditional-json" report into findings, with plain-English text for the common alerts.
import type { FindingInput, Fix, Severity } from "./findings";

interface ZapInstance {
  readonly uri?: string;
  readonly param?: string;
  readonly evidence?: string;
}

interface ZapAlert {
  readonly pluginid?: string;
  readonly alertRef?: string;
  readonly name?: string;
  readonly alert?: string;
  readonly riskcode?: string;
  readonly confidence?: string;
  readonly desc?: string;
  readonly solution?: string;
  readonly reference?: string;
  readonly instances?: readonly ZapInstance[];
  readonly count?: string;
}

export interface ZapReport {
  readonly site?: readonly { readonly "@name"?: string; readonly alerts?: readonly ZapAlert[] }[];
}

const RISKS: readonly Severity[] = ["info", "low", "medium", "high"];
const FALSE_POSITIVE = "0";
const MAX_EXAMPLES = 3;
const MAX_EVIDENCE = 2000;
const MAX_TEXT = 1200;
const MAX_STEPS = 6;
const MAX_REFS = 5;
const MAX_ALERTS_PER_RULE = 10;
const MAX_DEPTH = 5;
const GENERIC_STEPS = ["Read the details and fix the page or setting it names.", "Click Rescan this to confirm."];

/**
 * Alerts we don't report. Some repeat what the Website settings check already says
 * (HSTS, CSP missing, framing, nosniff, server version, X-Powered-By). The rest are notes, not risks.
 */
const SKIPPED = new Set([
  "10035", "10038", "10020", "10021", "10036", "10037",
  "10109", "10111", "10112", "10050", "10049", "10015", "10096", "10027", "10094", "10116", "90004", "10104",
]);

interface Plain {
  readonly title: string;
  readonly summary: string;
  readonly steps: readonly string[];
}

const PLAIN: Readonly<Record<string, Plain>> = {
  "10010": {
    title: "A cookie can be read by scripts on the page (no HttpOnly)",
    summary: "If someone gets a script onto your site, they can steal this cookie. For login cookies, that means taking over the account.",
    steps: ["Add the HttpOnly flag to the cookie when your app sets it.", "Most frameworks have a setting for this, such as session.cookie_httponly in PHP or httpOnly: true in Express."],
  },
  "10011": {
    title: "A cookie can be sent without encryption (no Secure flag)",
    summary: "The browser may send this cookie over plain HTTP, where anyone on the same network can read it.",
    steps: ["Add the Secure flag to the cookie when your app sets it.", "Make sure the whole site works over HTTPS."],
  },
  "10054": {
    title: "A cookie has no SameSite setting",
    summary: "Without SameSite, other websites can make the browser send this cookie along with their requests, which helps cross-site request forgery.",
    steps: ["Set SameSite=Lax (or Strict) on the cookie.", "Use SameSite=None only for cookies that must work across sites, and always with Secure."],
  },
  "10003": {
    title: "Your site uses a JavaScript library with known security holes",
    summary: "An old version of a library on your pages has published flaws. Attackers look for these because the attacks are already written.",
    steps: ["Update the library named in the details to its latest version.", "If you load it from a CDN, change the version in the script link.", "Click Rescan this to confirm."],
  },
  "10098": {
    title: "Any website can read your responses (open CORS)",
    summary: "Your server tells browsers that any website may read its responses. If those responses hold private data, other sites can grab it.",
    steps: ["Replace Access-Control-Allow-Origin: * with the exact sites that need access.", "Never allow every origin on pages that use logins or cookies."],
  },
  "10202": {
    title: "A form has no anti-forgery token",
    summary: "Another website could trick a logged-in visitor into sending this form without knowing it.",
    steps: ["Add a CSRF token to forms that change data, and check it on the server.", "Most frameworks do this for you once it's turned on.", "Setting SameSite on login cookies also helps."],
  },
  "10017": {
    title: "Your pages load scripts from other websites",
    summary: "If one of those sites is hacked or sold, the script it serves runs on your pages with full access.",
    steps: ["Host the scripts yourself where you can.", "For scripts you load from a CDN, add an integrity (SRI) hash to the script tag."],
  },
  "10055": {
    title: "Your Content-Security-Policy has weak spots",
    summary: "Your site sends a CSP, but some of its rules are too loose to stop injected scripts.",
    steps: ["Read the details to see which rule is loose, such as unsafe-inline or a wildcard source.", "Tighten that rule, test the site, and click Rescan this."],
  },
  "10063": {
    title: "No Permissions-Policy header",
    summary: "This header turns off browser features your site doesn't use, like the camera or location, so injected code can't use them either.",
    steps: ["Add a header such as: Permissions-Policy: camera=(), microphone=(), geolocation=()", "Allow only the features your site needs."],
  },
  "10040": {
    title: "Secure pages load files over plain HTTP (mixed content)",
    summary: "Some files on your HTTPS pages come over HTTP. Someone on the network can swap them, and browsers may block them.",
    steps: ["Change every http:// link to a script, image or style on the page to https://.", "Add the header Content-Security-Policy: upgrade-insecure-requests as a backstop."],
  },
  "10023": {
    title: "Pages show debug error messages",
    summary: "Error pages show details about your code and setup that help attackers plan their next step.",
    steps: ["Turn off debug mode in production.", "Show a plain error page to visitors and log the details on the server."],
  },
  "10044": {
    title: "A redirect page also sends page content",
    summary: "A page that sends visitors elsewhere still includes a full page body. That body can hold data meant only for logged-in users.",
    steps: ["Make redirect responses send no page body, or only a short link.", "In most frameworks, stop rendering the page after you send the redirect."],
  },
  "2": {
    title: "Pages reveal internal IP addresses",
    summary: "Your pages contain private network addresses, which tells attackers how your network is laid out.",
    steps: ["Find where the address comes from (often a header, comment or error message) and remove it."],
  },
  "3": {
    title: "Login session IDs appear in links",
    summary: "Session IDs in the address bar end up in logs, bookmarks and shared links, where others can use them to take over the session.",
    steps: ["Keep session IDs in cookies only.", "Turn off URL-based sessions in your framework."],
  },
  "10062": {
    title: "Pages may contain personal data",
    summary: "Something that looks like personal data, such as a card number, was found in a page.",
    steps: ["Check the page in the details and remove the data if it's real.", "Mask numbers like cards and IDs before showing them."],
  },
  "10099": {
    title: "Pages leak source code",
    summary: "Parts of your server code are visible in pages, which can reveal passwords, file paths or flaws.",
    steps: ["Check the page in the details and remove the code.", "Make sure the web server runs your code files instead of serving them as text."],
  },
};

// Strips HTML tags from ZAP's text. Matches: "<p>", "</p>", "<br/>". Rejects: "a < b and b > c" (spaces around).
// https://regex101.com/r/z6nTqf/1
const TAG = /<\/?[a-z][^>]*>/gi;
// Finds links in ZAP's reference list. Matches: "https://owasp.org/x". Rejects: "owasp.org" (no scheme).
// https://regex101.com/r/9QmWnA/1
const LINK = /https?:\/\/[^\s<"]+/g;

// The five HTML entities ZAP uses. Matches: "&amp;", "&#39;". Rejects: "&nbsp;", "& amp;".
// https://regex101.com/r/Xc1v0q/1
const ENTITY = /&(amp|lt|gt|quot|#39);/g;
// Runs of whitespace, folded to one space. Matches: "  ", "\n\t". Rejects: "a" (no space).
// https://regex101.com/r/4hEwZb/1
const SPACES = /\s+/g;
// The end of a ZAP paragraph. Matches: "</p>", "</P>". Rejects: "<p>", "</pre>".
// https://regex101.com/r/0wq3pP/1
const PARAGRAPH_END = /<\/p>/i;

const ENTITIES: Readonly<Record<string, string>> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

export function plainText(html: string): string {
  const text = html.replace(TAG, " ").replace(ENTITY, (entity) => ENTITIES[entity] ?? entity);
  return text.replace(SPACES, " ").trim();
}

/** ZAP writes paragraphs as <p> blocks. Each becomes one step. */
function paragraphs(html: string): readonly string[] {
  return html.split(PARAGRAPH_END).map(plainText).filter(Boolean);
}

const fingerprintOf = (alert: ZapAlert): string => `zap:${alert.alertRef || alert.pluginid || alert.name || "unknown"}`;

function evidence(instances: readonly ZapInstance[], total: number): string {
  const lines = instances.map((item) => {
    const where = item.param ? ` (${item.param})` : "";
    const found = item.evidence ? `: ${item.evidence}` : "";
    return `${item.uri ?? ""}${where}${found}`;
  });
  const examples = [...new Set(lines)].slice(0, MAX_EXAMPLES);
  const pages = total === 1 ? "1 place" : `${total} places`;
  return [`Seen in ${pages}.`, ...examples].join("\n").slice(0, MAX_EVIDENCE);
}

function toFinding(alert: ZapAlert, instances: readonly ZapInstance[], total: number): FindingInput {
  const plain = PLAIN[alert.pluginid ?? ""];
  const solution = paragraphs(alert.solution ?? "").slice(0, MAX_STEPS);
  const fallback = solution.length ? solution : GENERIC_STEPS;
  const fix: Fix = { steps: plain?.steps ?? fallback };
  const name = alert.alert || alert.name || "Website issue";
  return {
    fingerprint: fingerprintOf(alert),
    scanner: "zap",
    severity: RISKS[Number(alert.riskcode)] ?? "info",
    title: plain?.title ?? name,
    summary: plain?.summary ?? plainText(alert.desc ?? "").slice(0, MAX_TEXT),
    fix,
    evidence: evidence(instances, total),
    refs: [...new Set(alert.reference?.match(LINK) ?? [])].slice(0, MAX_REFS),
  };
}

/** One finding per kind of alert, joining the same alert seen on http:// and https://. */
export function zapFindings(report: ZapReport): readonly FindingInput[] {
  const alerts = (report.site ?? [])
    .flatMap((site) => site.alerts ?? [])
    .filter((alert) => !SKIPPED.has(alert.pluginid ?? "") && alert.confidence !== FALSE_POSITIVE);
  const groups = alerts.reduce<ReadonlyMap<string, readonly ZapAlert[]>>(
    (map, alert) => new Map(map).set(fingerprintOf(alert), [...(map.get(fingerprintOf(alert)) ?? []), alert]),
    new Map(),
  );
  return [...groups.values()].map((group) => {
    const instances = group.flatMap((alert) => alert.instances ?? []);
    const total = group.reduce((sum, alert) => sum + (Number(alert.count) || (alert.instances?.length ?? 0)), 0);
    return toFinding(group[0], instances, total);
  });
}

const SPIDER_MINUTES = 2;
const PASSIVE_MINUTES = 5;

/** The ZAP automation plan: crawl only this site, wait for the passive rules, write a JSON report. JSON is valid YAML. */
export function zapPlan(startUrl: string, reportDir: string, userAgent: string): string {
  const { origin, hostname } = new URL(startUrl);
  const host = hostname.replaceAll(".", "\\.");
  return JSON.stringify({
    env: {
      contexts: [{ name: "site", urls: [startUrl], includePaths: [`^https?://${host}(:\\d+)?(/.*)?$`] }],
      parameters: { failOnError: false, failOnWarning: false, progressToStdout: false },
    },
    jobs: [
      { type: "passiveScan-config", parameters: { maxAlertsPerRule: MAX_ALERTS_PER_RULE, scanOnlyInScope: true } },
      { type: "spider", parameters: { context: "site", url: `${origin}/`, maxDuration: SPIDER_MINUTES, maxDepth: MAX_DEPTH, userAgent } },
      { type: "passiveScan-wait", parameters: { maxDuration: PASSIVE_MINUTES } },
      { type: "report", parameters: { template: "traditional-json", reportDir, reportFile: "zap", reportTitle: "ScanLantern" } },
    ],
  });
}
