// Turns an OWASP ZAP "traditional-json" report into findings, with plain-English text for the common alerts.
import type { ApiKind } from "./api";
import type { LoginSetup } from "./login";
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

const ATTACK_PLAIN: readonly (Plain & { readonly ids: readonly string[] })[] = [
  {
    ids: ["40018", "40019", "40020", "40021", "40022", "40024", "40027", "90018"],
    title: "A page can be tricked into running database commands (SQL injection)",
    summary: "An attacker can read, change or delete data in your database through this page, often including every user's details.",
    steps: ["Use parameterized queries (prepared statements) wherever the page talks to the database.", "Never build SQL by joining user input into a string.", "Click Rescan this to confirm."],
  },
  {
    ids: ["40012", "40014", "40016", "40017", "40026"],
    title: "A page can be made to run an attacker's script (cross-site scripting)",
    summary: "An attacker can send a link or save content that runs their own script in your visitors' browsers, which can steal logins and act as the user.",
    steps: ["Escape everything a user sends before you put it in a page. Most template engines do this unless you turn it off.", "Add a strict Content-Security-Policy as a second line of defense.", "Click Rescan this to confirm."],
  },
  {
    ids: ["6"],
    title: "Files outside the website can be read (path traversal)",
    summary: "By adding ../ to a file name, an attacker can read files the website was never meant to show, such as passwords and settings.",
    steps: ["Never build file paths from user input. Map user choices to a fixed list of files instead.", "If you must, resolve the full path and check it stays inside the allowed folder.", "Click Rescan this to confirm."],
  },
  {
    ids: ["7"],
    title: "The site loads files from an address an attacker controls (remote file inclusion)",
    summary: "An attacker can make the server fetch and run their own file, which usually means full control of the server.",
    steps: ["Never pass user input to include, require or file-loading functions.", "In PHP, set allow_url_include = Off.", "Click Rescan this to confirm."],
  },
  {
    ids: ["90020"],
    title: "Attackers can run commands on your server (command injection)",
    summary: "User input reaches a system command. An attacker can run any command on the server with the website's permissions.",
    steps: ["Don't call shell commands with user input. Use a library function instead.", "If you must, pass arguments as a list without a shell, and allow only known-safe values.", "Click Rescan this to confirm."],
  },
  {
    ids: ["90019", "90035", "90036", "40043", "40045"],
    title: "Attackers can run code on your server (code injection)",
    summary: "User input is run as code on the server. An attacker can take full control of the website and the server.",
    steps: ["Update the framework or library named in the details to its latest version.", "Never pass user input to eval, template rendering or similar functions.", "Click Rescan this to confirm."],
  },
  {
    ids: ["90023"],
    title: "XML uploads can read server files (XXE)",
    summary: "The XML parser follows outside references in uploaded XML, so an attacker can read server files or reach internal systems.",
    steps: ["Turn off DTDs and external entities in your XML parser.", "Most languages have a safe setting, such as disallow-doctype-decl in Java.", "Click Rescan this to confirm."],
  },
  {
    ids: ["40003"],
    title: "Attackers can add their own headers to responses (CRLF injection)",
    summary: "User input with line breaks ends up in response headers, which lets attackers set cookies or poison caches.",
    steps: ["Strip carriage returns and line feeds from anything you put in a header.", "Use your framework's header and redirect functions, which usually do this.", "Click Rescan this to confirm."],
  },
  {
    ids: ["20019"],
    title: "Links on your site can send visitors anywhere (open redirect)",
    summary: "Attackers use links to your trusted domain that land on their phishing page.",
    steps: ["Only redirect to paths on your own site, or to a fixed list of allowed sites.", "Click Rescan this to confirm."],
  },
  {
    ids: ["40034", "40032", "40035", "10095", "41", "42", "40028", "40029", "40042", "10045"],
    title: "A private file can be downloaded from your site",
    summary: "A file meant to stay private, such as settings, a backup, source code or a debug log, can be downloaded by anyone.",
    steps: ["Delete the file named in the details from the web folder, or block it in the web server.", "If it held passwords or keys, change them now.", "Click Rescan this to confirm."],
  },
  {
    ids: ["0"],
    title: "Folders on your site list their files",
    summary: "Anyone can see every file in these folders, including ones you didn't link to.",
    steps: ["Turn off directory listing: Options -Indexes in Apache, autoindex off in Nginx.", "Click Rescan this to confirm."],
  },
  {
    ids: ["90034"],
    title: "Your server can be used to reach your cloud account's secrets",
    summary: "The site fetches addresses an attacker picks, including the cloud metadata service that holds your server's access keys.",
    steps: ["Don't fetch URLs taken from user input, or allow only a fixed list of hosts.", "On AWS, require IMDSv2 so the metadata service can't be reached this way.", "Click Rescan this to confirm."],
  },
];

const PLAIN_BY_ID: Readonly<Record<string, Plain>> = {
  ...PLAIN,
  ...Object.fromEntries(ATTACK_PLAIN.flatMap(({ ids, ...plain }) => ids.map((id) => [id, plain]))),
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

/** Which run made the report: the passive crawl, the attack scan or the API scan. It names the scanner and starts every fingerprint. */
export type ZapMode = "zap" | "attack" | "api";

const fingerprintOf = (alert: ZapAlert, mode: ZapMode): string => `${mode}:${alert.alertRef || alert.pluginid || alert.name || "unknown"}`;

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

function toFinding(alert: ZapAlert, instances: readonly ZapInstance[], total: number, mode: ZapMode): FindingInput {
  const plain = PLAIN_BY_ID[alert.pluginid ?? ""];
  const solution = paragraphs(alert.solution ?? "").slice(0, MAX_STEPS);
  const fallback = solution.length ? solution : GENERIC_STEPS;
  const fix: Fix = { steps: plain?.steps ?? fallback };
  const name = alert.alert || alert.name || "Website issue";
  return {
    fingerprint: fingerprintOf(alert, mode),
    scanner: mode,
    severity: RISKS[Number(alert.riskcode)] ?? "info",
    title: plain?.title ?? name,
    summary: plain?.summary ?? plainText(alert.desc ?? "").slice(0, MAX_TEXT),
    fix,
    evidence: evidence(instances, total),
    refs: [...new Set(alert.reference?.match(LINK) ?? [])].slice(0, MAX_REFS),
  };
}

/** One finding per kind of alert, joining the same alert seen on http:// and https://. */
export function zapFindings(report: ZapReport, mode: ZapMode = "zap"): readonly FindingInput[] {
  const alerts = (report.site ?? [])
    .flatMap((site) => site.alerts ?? [])
    .filter((alert) => !SKIPPED.has(alert.pluginid ?? "") && alert.confidence !== FALSE_POSITIVE);
  const groups = alerts.reduce<ReadonlyMap<string, readonly ZapAlert[]>>(
    (map, alert) => new Map(map).set(fingerprintOf(alert, mode), [...(map.get(fingerprintOf(alert, mode)) ?? []), alert]),
    new Map(),
  );
  return [...groups.values()].map((group) => {
    const instances = group.flatMap((alert) => alert.instances ?? []);
    const total = group.reduce((sum, alert) => sum + (Number(alert.count) || (alert.instances?.length ?? 0)), 0);
    return toFinding(group[0], instances, total, mode);
  });
}

const SPIDER_MINUTES = 2;
const PASSIVE_MINUTES = 5;

const ATTACK_MINUTES = 20;
const ATTACK_RULE_MINUTES = 3;
const ATTACK_THREADS = 2;

/** An API to import, with any uploaded definition already written to disk. */
export interface ZapApi {
  readonly kind: ApiKind;
  readonly definitionUrl: string | null;
  readonly definitionPath: string | null;
  readonly baseUrl: string;
}

export interface ZapOptions {
  readonly mode?: ZapMode;
  /** Caps the attack rules. Defaults to 20 minutes. */
  readonly attackMinutes?: number;
  /** Needed for API scans. */
  readonly api?: ZapApi;
  /** How to log in, when the target has a login set up. */
  readonly login?: LoginSetup;
}

const SCAN_USER = "scan-user";
// Keeps a logged-in crawl from logging itself out. Matches: "/logout", "/sign-out", "/users/log_out". Rejects: "/login", "/blog/outdoors".
// https://regex101.com/r/c8LhVd/1
const LOGOUT_PATHS = ".*/(log|sign)[-_]?out.*";

/** Java's \Q...\E quotes the text, so ZAP matches it as plain text. */
const literal = (text: string): string => `\\Q${text.replaceAll("\\E", "\\E\\\\E\\Q")}\\E`;

/** Adds the target's headers to every request to its host. */
function replacerJob(login: LoginSetup, hostPattern: string): Record<string, unknown> {
  return {
    type: "replacer",
    parameters: { deleteAllRules: true },
    rules: login.headers.map((header) => ({
      description: `scan login ${header.name}`,
      url: hostPattern,
      matchType: "req_header",
      matchString: header.name,
      matchRegex: false,
      replacementString: header.value,
      tokenProcessing: false,
    })),
  };
}

/** The context's login settings for a login form, or nothing. */
function formLogin(login: LoginSetup | undefined): Record<string, unknown> {
  if (login?.method !== "form" || !login.loginUrl) return {};
  return {
    excludePaths: [LOGOUT_PATHS],
    authentication: {
      method: "form",
      parameters: { loginPageUrl: login.loginUrl, loginRequestUrl: login.loginUrl, loginRequestBody: `${login.userField}={%username%}&${login.passField}={%password%}` },
      verification: { method: "response", loggedInRegex: literal(login.loggedInText) },
    },
    sessionManagement: { method: "cookie" },
    users: [{ name: SCAN_USER, credentials: { username: login.username, password: login.password } }],
  };
}

function activeScan(minutes: number, user: Record<string, string>): Record<string, unknown> {
  return {
    type: "activeScan",
    parameters: {
      ...user,
      context: "site",
      maxRuleDurationInMins: ATTACK_RULE_MINUTES,
      maxScanDurationInMins: minutes,
      threadPerHost: ATTACK_THREADS,
      handleAntiCSRFTokens: true,
      injectPluginIdInHeader: true,
    },
  };
}

/** The job that teaches ZAP the API's endpoints. Every request goes to the base address on the target's host. */
function importJob(api: ZapApi): Record<string, unknown> {
  if (api.kind === "graphql") {
    const file = api.definitionPath ? { schemaFile: api.definitionPath } : {};
    const link = api.definitionUrl && !api.definitionPath ? { schemaUrl: api.definitionUrl } : {};
    return { type: "graphql", parameters: { endpoint: api.baseUrl, ...file, ...link } };
  }
  const source = api.definitionPath ? { apiFile: api.definitionPath } : { apiUrl: api.definitionUrl };
  return { type: "openapi", parameters: { ...source, targetUrl: api.baseUrl, context: "site" } };
}

const passiveWait = { type: "passiveScan-wait", parameters: { maxDuration: PASSIVE_MINUTES } };
const passiveOn = { type: "passiveScan-config", parameters: { maxAlertsPerRule: MAX_ALERTS_PER_RULE, scanOnlyInScope: true } };

/** The jobs after the context is set up, for each kind of run. */
function jobsFor(origin: string, userAgent: string, options: ZapOptions, hostPattern: string): readonly Record<string, unknown>[] {
  const { login, mode } = options;
  const user: Record<string, string> = login?.method === "form" ? { user: SCAN_USER } : {};
  // The passive crawl only follows links and GET forms. Only the attack scan submits POST forms.
  const spiderParams = { ...user, context: "site", url: `${origin}/`, maxDuration: SPIDER_MINUTES, maxDepth: MAX_DEPTH, userAgent, postForm: mode === "attack" };
  const spider = { type: "spider", parameters: spiderParams };
  const minutes = options.attackMinutes ?? ATTACK_MINUTES;
  const headers = login?.method === "headers" && login.headers.length ? [replacerJob(login, hostPattern)] : [];
  if (mode === "attack") return [{ type: "passiveScan-config", parameters: { disableAllRules: true, scanOnlyInScope: true } }, ...headers, spider, activeScan(minutes, user)];
  if (mode === "api" && options.api) return [passiveOn, ...headers, importJob(options.api), passiveWait, activeScan(minutes, user)];
  return [passiveOn, ...headers, spider, passiveWait];
}

/**
 * The ZAP automation plan. The crawl stays on this site; the attack run turns passive rules off so its report only holds
 * what the attacks found; the API run imports the definition instead of crawling. JSON is valid YAML.
 */
export function zapPlan(startUrl: string, reportDir: string, userAgent: string, options: ZapOptions = {}): string {
  const { origin, hostname } = new URL(startUrl);
  const host = hostname.replaceAll(".", "\\.");
  const hostPattern = `^https?://${host}(:\\d+)?(/.*)?$`;
  return JSON.stringify({
    env: {
      contexts: [{ name: "site", urls: [startUrl], includePaths: [hostPattern], ...formLogin(options.login) }],
      parameters: { failOnError: false, failOnWarning: false, progressToStdout: false },
    },
    jobs: [...jobsFor(origin, userAgent, options, hostPattern), { type: "report", parameters: { template: "traditional-json", reportDir, reportFile: "zap", reportTitle: "ScanLantern" } }],
  });
}
