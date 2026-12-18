// Jira Cloud, Linear and GitHub Issues clients. Every call maps tracker errors to one of five codes the queue acts on.
import { isIP } from "node:net";
import { SEVERITIES, type Severity } from "./findings";
import { resolvePublic } from "./net";
import { adfText, ticketAdf, ticketMarkdown, ticketTitle, type TicketContent } from "./ticket-format";

export const TRACKER_KINDS = ["jira", "linear", "github"] as const;
export type TrackerKind = (typeof TRACKER_KINDS)[number];
export const isTrackerKind = (value: string): value is TrackerKind => TRACKER_KINDS.some((kind) => kind === value);
export const TRACKER_LABEL: Readonly<Record<TrackerKind, string>> = { jira: "Jira", linear: "Linear", github: "GitHub Issues" };

/**
 * auth: the token is wrong, revoked or lacks access. gone: the ticket or project no longer exists.
 * rate: slow down and try later. bad: the tracker refused this request. down: the tracker or network failed.
 */
export type TrackerErrorCode = "auth" | "gone" | "rate" | "bad" | "down";

export class TrackerError extends Error {
  constructor(
    readonly code: TrackerErrorCode,
    message: string,
    readonly retryAfterSeconds: number | null = null,
    /** The tracker's reply, when there was one. */
    readonly body: unknown = null,
  ) {
    super(message);
  }
}

export interface Choice {
  readonly id: string;
  readonly name: string;
}

export interface Created {
  readonly id: string;
  readonly key: string;
  readonly url: string;
}

export type RemoteState = "open" | "closed" | "deleted";

export interface Credentials {
  readonly kind: TrackerKind;
  readonly token: string;
  /** Jira: the https site, like "https://acme.atlassian.net". */
  readonly site: string | null;
  /** Jira: the email the token belongs to. */
  readonly account: string | null;
  /** Jira project key, Linear team id, or GitHub owner/repo. */
  readonly project: string | null;
  /** Jira issue type id. */
  readonly issueType: string | null;
}

export interface Tracker {
  /** Projects (Jira), teams (Linear) or repos (GitHub) the token can reach. Also proves the token works. */
  projects(): Promise<readonly Choice[]>;
  create(content: TicketContent): Promise<Created>;
  comment(id: string, note: string): Promise<void>;
  /** Comments, then moves the ticket to done. Returns false when the workflow had no way to get there, so only the comment was left. */
  close(id: string, note: string): Promise<boolean>;
  reopen(id: string, note: string): Promise<boolean>;
  state(id: string): Promise<RemoteState>;
}

export interface TrackerOptions {
  /** Checks a Jira host is public before each call. Tests swap it out. */
  readonly checkHost?: (host: string) => Promise<unknown>;
}

const TIMEOUT_MS = 15_000;
const MAX_MESSAGE = 300;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_GONE = 410;
const HTTP_TOO_MANY = 429;
const HTTP_CLIENT_MIN = 400;
const HTTP_SERVER_MIN = 500;
const MS_PER_SECOND = 1000;
const DEFAULT_WAIT_SECONDS = 60;
const PAGE = 100;
const FIELD_PAGE = 200;

type Json = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): readonly Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const field = (value: unknown, key: string): unknown => (isObject(value) ? value[key] : undefined);
const str = (value: unknown): string => (typeof value === "string" || typeof value === "number" ? String(value) : "");

/** The tracker's own words for what went wrong, from the shapes Jira, GitHub and Linear use. */
function messageIn(body: unknown): string {
  const jiraMessages = field(body, "errorMessages");
  const jiraFields = field(body, "errors");
  const parts = [
    ...(Array.isArray(jiraMessages) ? jiraMessages.map(str) : []),
    ...(isObject(jiraFields) ? Object.entries(jiraFields).map(([name, value]) => `${name}: ${str(value)}`) : []),
    ...list(jiraFields).map((error) => str(error.message)),
    str(field(body, "message")),
  ].filter(Boolean);
  return parts.join(" ").slice(0, MAX_MESSAGE);
}

/** Seconds to wait from Retry-After, or from GitHub's reset time. */
function waitSeconds(headers: Headers): number {
  const after = Number(headers.get("retry-after"));
  if (after > 0) return after;
  const reset = Number(headers.get("x-ratelimit-reset"));
  if (reset > 0) return Math.max(1, Math.ceil(reset - Date.now() / MS_PER_SECOND));
  return DEFAULT_WAIT_SECONDS;
}

const rateLimited = (response: Response): boolean =>
  response.status === HTTP_TOO_MANY ||
  (response.status === HTTP_FORBIDDEN && (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after")));

function errorFor(response: Response, body: unknown, what: string): TrackerError {
  const said = messageIn(body);
  const detail = said ? ` ${said}` : "";
  if (rateLimited(response)) return new TrackerError("rate", `${what} asked us to slow down.`, waitSeconds(response.headers), body);
  if (response.status === HTTP_UNAUTHORIZED || response.status === HTTP_FORBIDDEN) return new TrackerError("auth", `${what} refused the token (${response.status}).${detail}`, null, body);
  if (response.status === HTTP_NOT_FOUND || response.status === HTTP_GONE) return new TrackerError("gone", `${what} says it doesn't exist (${response.status}).${detail}`, null, body);
  if (response.status >= HTTP_SERVER_MIN || response.status < HTTP_CLIENT_MIN) return new TrackerError("down", `${what} had an error (${response.status}).`, null, body);
  return new TrackerError("bad", `${what} refused the request (${response.status}).${detail}`, null, body);
}

/** One JSON call. Redirects are refused so a tracker can't send us somewhere else. */
async function call(what: string, url: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) }).catch((error: unknown) => {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new TrackerError("down", timedOut ? `${what} didn't answer in ${TIMEOUT_MS / MS_PER_SECOND} seconds.` : `Couldn't reach ${what}.`);
  });
  const raw = await response.text().catch(() => "");
  const body = parseJson(raw);
  if (!response.ok) throw errorFor(response, body, what);
  if (body === undefined) throw new TrackerError("down", `${what} sent a reply we couldn't read.`);
  return body;
}

/** JSON, null for an empty reply, or undefined when it isn't JSON (like an HTML error page from a proxy). */
function parseJson(raw: string): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown; // checked field by field by the callers
  } catch {
    return undefined;
  }
}

const jsonInit = (method: string, headers: Readonly<Record<string, string>>, body?: unknown): RequestInit => ({
  method,
  headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "ScanLantern-Tickets", ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});

// ---------- Jira Cloud ----------

export class SiteError extends Error {}

// Matches a Jira site's host part after https://, like "acme.atlassian.net"; rejects "acme.atlassian.net:8443" because ports aren't allowed.
// https://regex101.com/?flavor=javascript&regex=%5E%5Ba-z0-9.-%5D%2B%24&testString=acme.atlassian.net%0Aacme.atlassian.net%3A8443
const SITE_HOST = /^[a-z0-9.-]+$/;

/** "acme.atlassian.net" or "https://acme.atlassian.net/jira/your-work" becomes "https://acme.atlassian.net". Only https, no IPs or ports. */
export function normalizeSite(input: string): string {
  const raw = input.trim().toLowerCase();
  const withScheme = raw.includes("://") ? raw : `https://${raw}`;
  const url = URL.canParse(withScheme) ? new URL(withScheme) : null;
  if (!url || url.protocol !== "https:") throw new SiteError("Enter your Jira site as https://your-team.atlassian.net.");
  if (url.port || url.username || isIP(url.hostname) || !SITE_HOST.test(url.hostname) || !url.hostname.includes(".")) throw new SiteError("Enter your Jira site as https://your-team.atlassian.net.");
  return `https://${url.hostname}`;
}

type CategoryKey = "new" | "indeterminate" | "done";

class Jira implements Tracker {
  private readonly auth: string;
  private readonly checkHost: (host: string) => Promise<unknown>;

  constructor(
    private readonly creds: Credentials,
    options: TrackerOptions,
  ) {
    this.auth = `Basic ${Buffer.from(`${creds.account ?? ""}:${creds.token}`).toString("base64")}`;
    this.checkHost = options.checkHost ?? resolvePublic;
  }

  private get site(): string {
    return normalizeSite(this.creds.site ?? "");
  }

  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    const site = this.site;
    await this.checkHost(new URL(site).hostname).catch((error: unknown) => {
      throw new TrackerError("bad", error instanceof Error ? error.message : "That Jira site can't be reached.");
    });
    return call("Jira", `${site}${path}`, jsonInit(method, { Authorization: this.auth }, body));
  }

  async projects(): Promise<readonly Choice[]> {
    const body = await this.request("GET", `/rest/api/3/project/search?maxResults=${PAGE}&orderBy=name`);
    return list(field(body, "values")).map((project) => ({ id: str(project.key), name: `${str(project.name)} (${str(project.key)})` }));
  }

  async issueTypes(project: string): Promise<readonly Choice[]> {
    const body = await this.request("GET", `/rest/api/3/issue/createmeta/${encodeURIComponent(project)}/issuetypes?maxResults=${PAGE}`);
    const types = list(field(body, "issueTypes") ?? field(body, "values"));
    return types.filter((type) => type.subtask !== true).map((type) => ({ id: str(type.id), name: str(type.name) }));
  }

  /** Required fields on the create screen we can't fill. Any of these would make every create fail. */
  async blockers(project: string, issueType: string): Promise<readonly string[]> {
    const body = await this.request("GET", `/rest/api/3/issue/createmeta/${encodeURIComponent(project)}/issuetypes/${encodeURIComponent(issueType)}?maxResults=${FIELD_PAGE}`);
    const fields = list(field(body, "fields") ?? field(body, "values"));
    return fields
      .filter((item) => item.required === true && item.hasDefaultValue !== true && !JIRA_FILLED.has(str(item.fieldId ?? item.key)))
      .map((item) => str(item.name) || str(item.fieldId));
  }

  async create(content: TicketContent): Promise<Created> {
    const body = await this.request("POST", "/rest/api/3/issue", {
      fields: { project: { key: this.creds.project }, issuetype: { id: this.creds.issueType }, summary: ticketTitle(content), description: ticketAdf(content) },
    });
    const key = str(field(body, "key"));
    return { id: str(field(body, "id")), key, url: `${this.site}/browse/${key}` };
  }

  async comment(id: string, note: string): Promise<void> {
    await this.request("POST", `/rest/api/3/issue/${encodeURIComponent(id)}/comment`, { body: adfText(note) });
  }

  /** Moves the ticket along the first transition that lands in one of the wanted status categories, in order of preference. */
  private async move(id: string, wanted: readonly CategoryKey[]): Promise<boolean> {
    const body = await this.request("GET", `/rest/api/3/issue/${encodeURIComponent(id)}/transitions`);
    const transitions = list(field(body, "transitions"));
    const categoryOf = (transition: Json): string => str(field(field(field(transition, "to"), "statusCategory"), "key"));
    const pick = wanted.map((category) => transitions.find((transition) => categoryOf(transition) === category)).find(Boolean);
    if (!pick) return false;
    await this.request("POST", `/rest/api/3/issue/${encodeURIComponent(id)}/transitions`, { transition: { id: str(pick.id) } });
    return true;
  }

  async close(id: string, note: string): Promise<boolean> {
    await this.comment(id, note);
    return this.move(id, ["done"]);
  }

  async reopen(id: string, note: string): Promise<boolean> {
    await this.comment(id, note);
    return this.move(id, ["new", "indeterminate"]);
  }

  async state(id: string): Promise<RemoteState> {
    const body = await this.request("GET", `/rest/api/3/issue/${encodeURIComponent(id)}?fields=status`).catch(gone);
    if (body === GONE) return "deleted";
    return str(field(field(field(field(body, "fields"), "status"), "statusCategory"), "key")) === "done" ? "closed" : "open";
  }
}

/** Fields our create call fills, or that Jira fills itself. */
const JIRA_FILLED: ReadonlySet<string> = new Set(["project", "issuetype", "summary", "description", "reporter"]);

const GONE = Symbol("gone");
function gone(error: unknown): typeof GONE {
  if (error instanceof TrackerError && error.code === "gone") return GONE;
  throw error;
}

// ---------- Linear ----------

const LINEAR_URL = "https://api.linear.app/graphql";

/** Linear priority: 1 urgent, 2 high, 3 medium, 4 low, 0 none. */
const URGENT = 1;
const HIGH = 2;
const MEDIUM = 3;
const LOW = 4;
const NO_PRIORITY = 0;
const LINEAR_PRIORITY: Readonly<Record<Severity, number>> = { critical: URGENT, high: HIGH, medium: MEDIUM, low: LOW, info: NO_PRIORITY };

// Matches "not found" in any case, like "Entity not found: Issue"; leaves "Found 3 issues" alone.
// https://regex101.com/?flavor=javascript&flags=i&regex=not%20found&testString=Entity%20not%20found%3A%20Issue%0AFound%203%20issues
const NOT_FOUND = /not found/i;

/** Linear answers GraphQL errors with 200 or 400 and an errors list. These map them to our codes. */
function linearError(errors: readonly Json[]): TrackerError {
  const first = errors[0] ?? {};
  const extensions = field(first, "extensions");
  const codes = [str(field(extensions, "code")), str(field(extensions, "type"))].join(" ").toLowerCase();
  const message = str(first.message).slice(0, MAX_MESSAGE) || "Linear refused the request.";
  if (codes.includes("ratelimit")) return new TrackerError("rate", "Linear asked us to slow down.", DEFAULT_WAIT_SECONDS);
  if (codes.includes("authentication") || codes.includes("forbidden")) return new TrackerError("auth", `Linear refused the key. ${message}`);
  if (NOT_FOUND.test(message)) return new TrackerError("gone", `Linear says it doesn't exist. ${message}`);
  return new TrackerError("bad", `Linear refused the request. ${message}`);
}

class Linear implements Tracker {
  constructor(private readonly creds: Credentials) {}

  private async query(query: string, variables: Json = {}): Promise<unknown> {
    const body = await call("Linear", LINEAR_URL, jsonInit("POST", { Authorization: this.creds.token }, { query, variables })).catch((error: unknown) => {
      const errors = error instanceof TrackerError ? list(field(error.body, "errors")) : [];
      if (errors.length) throw linearError(errors);
      throw error;
    });
    const errors = list(field(body, "errors"));
    if (errors.length) throw linearError(errors);
    return field(body, "data");
  }

  async projects(): Promise<readonly Choice[]> {
    const data = await this.query(`query { teams(first: ${PAGE}) { nodes { id name key } } }`);
    return list(field(field(data, "teams"), "nodes")).map((team) => ({ id: str(team.id), name: `${str(team.name)} (${str(team.key)})` }));
  }

  async create(content: TicketContent): Promise<Created> {
    const data = await this.query("mutation ($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier url } } }", {
      input: { teamId: this.creds.project, title: ticketTitle(content), description: ticketMarkdown(content), priority: LINEAR_PRIORITY[content.severity] },
    });
    const issue = field(field(data, "issueCreate"), "issue");
    if (!isObject(issue)) throw new TrackerError("bad", "Linear didn't make the issue.");
    return { id: str(issue.id), key: str(issue.identifier), url: str(issue.url) };
  }

  async comment(id: string, note: string): Promise<void> {
    await this.query("mutation ($input: CommentCreateInput!) { commentCreate(input: $input) { success } }", { input: { issueId: id, body: note } });
  }

  /** The team's first workflow state of one of the wanted types, in order of preference. */
  private async stateId(id: string, wanted: readonly string[]): Promise<string | null> {
    const data = await this.query("query ($id: String!) { issue(id: $id) { team { states { nodes { id type position } } } } }", { id });
    const states = [...list(field(field(field(field(data, "issue"), "team"), "states"), "nodes"))].sort((a, b) => Number(a.position) - Number(b.position));
    const pick = wanted.map((type) => states.find((state) => state.type === type)).find(Boolean);
    return pick ? str(pick.id) : null;
  }

  private async move(id: string, wanted: readonly string[]): Promise<boolean> {
    const stateId = await this.stateId(id, wanted);
    if (!stateId) return false;
    await this.query("mutation ($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }", { id, input: { stateId } });
    return true;
  }

  async close(id: string, note: string): Promise<boolean> {
    await this.comment(id, note);
    return this.move(id, ["completed"]);
  }

  async reopen(id: string, note: string): Promise<boolean> {
    await this.comment(id, note);
    return this.move(id, ["unstarted", "backlog", "triage"]);
  }

  async state(id: string): Promise<RemoteState> {
    const data = await this.query("query ($id: String!) { issue(id: $id) { state { type } } }", { id }).catch(gone);
    if (data === GONE) return "deleted";
    const type = str(field(field(field(data, "issue"), "state"), "type"));
    return type === "completed" || type === "canceled" ? "closed" : "open";
  }
}

// ---------- GitHub Issues ----------

const GITHUB_URL = "https://api.github.com";

// Matches "owner/repo" with GitHub's allowed characters, like "acme/web-app"; rejects "acme/../x" and "acme".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9-%5D%2B%5C%2F%5BA-Za-z0-9._-%5D%2B%24&testString=acme%2Fweb-app%0Aacme%2F..%2Fx%0Aacme
const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
export const isRepo = (value: string): boolean => REPO.test(value) && !value.endsWith("/..") && !value.endsWith("/.");

class GitHub implements Tracker {
  constructor(private readonly creds: Credentials) {}

  private request(method: string, path: string, body?: unknown): Promise<unknown> {
    return call("GitHub", `${GITHUB_URL}${path}`, jsonInit(method, { Authorization: `Bearer ${this.creds.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, body));
  }

  private get repo(): string {
    const repo = this.creds.project ?? "";
    if (!isRepo(repo)) throw new TrackerError("bad", "Pick a repository as owner/name.");
    return repo;
  }

  async projects(): Promise<readonly Choice[]> {
    const body = await this.request("GET", `/user/repos?per_page=${PAGE}&sort=updated`);
    return list(body).filter((repo) => repo.has_issues !== false && repo.archived !== true).map((repo) => ({ id: str(repo.full_name), name: str(repo.full_name) }));
  }

  async create(content: TicketContent): Promise<Created> {
    const body = await this.request("POST", `/repos/${this.repo}/issues`, { title: ticketTitle(content), body: ticketMarkdown(content) });
    const number = str(field(body, "number"));
    return { id: number, key: `#${number}`, url: str(field(body, "html_url")) };
  }

  async comment(id: string, note: string): Promise<void> {
    await this.request("POST", `/repos/${this.repo}/issues/${encodeURIComponent(id)}/comments`, { body: note });
  }

  async close(id: string, note: string): Promise<boolean> {
    await this.comment(id, note);
    await this.request("PATCH", `/repos/${this.repo}/issues/${encodeURIComponent(id)}`, { state: "closed", state_reason: "completed" });
    return true;
  }

  async reopen(id: string, note: string): Promise<boolean> {
    await this.request("PATCH", `/repos/${this.repo}/issues/${encodeURIComponent(id)}`, { state: "open" });
    await this.comment(id, note);
    return true;
  }

  async state(id: string): Promise<RemoteState> {
    const body = await this.request("GET", `/repos/${this.repo}/issues/${encodeURIComponent(id)}`).catch(gone);
    if (body === GONE) return "deleted";
    return field(body, "state") === "closed" ? "closed" : "open";
  }
}

const FACTORIES: Readonly<Record<TrackerKind, (creds: Credentials, options: TrackerOptions) => Tracker>> = {
  jira: (creds, options) => new Jira(creds, options),
  linear: (creds) => new Linear(creds),
  github: (creds) => new GitHub(creds),
};

export const trackerFor = (creds: Credentials, options: TrackerOptions = {}): Tracker => FACTORIES[creds.kind](creds, options);

/** The Jira-only setup calls: issue types for a project, and required fields we can't fill. */
export const jiraFor = (creds: Credentials, options: TrackerOptions = {}): Jira => new Jira(creds, options);

export const severityOrder = (severity: Severity): number => SEVERITIES.indexOf(severity);
