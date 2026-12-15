// How scans log in to a target: extra request headers (a token or session cookie) or a login form.

export const LOGIN_METHODS = ["headers", "form"] as const;
export type LoginMethod = (typeof LOGIN_METHODS)[number];
export const LOGIN_METHOD_LABEL: Readonly<Record<LoginMethod, string>> = { headers: "Headers or cookie", form: "Login form" };
export const isLoginMethod = (value: string): value is LoginMethod => (LOGIN_METHODS as readonly string[]).includes(value);

export interface LoginHeader {
  readonly name: string;
  readonly value: string;
}

/** A login with its secrets. Only the worker and the save action ever hold this. */
export interface LoginSetup {
  readonly method: LoginMethod;
  readonly headers: readonly LoginHeader[];
  readonly loginUrl: string | null;
  readonly userField: string;
  readonly passField: string;
  readonly username: string;
  readonly password: string;
  /** Text that only shows on pages when logged in, like "Log out". ZAP uses it to notice a lost session. */
  readonly loggedInText: string;
}

/** What the target page shows: never a header value or password. */
export interface LoginSummary {
  readonly method: LoginMethod;
  readonly headerNames: readonly string[];
  readonly loginUrl: string | null;
  readonly userField: string;
  readonly passField: string;
  readonly username: string;
  readonly loggedInText: string;
}

export interface LoginInput {
  readonly method: string;
  readonly headersText: string;
  readonly loginUrl: string;
  readonly userField: string;
  readonly passField: string;
  readonly username: string;
  readonly password: string;
  readonly loggedInText: string;
}

const MAX_HEADERS = 5;
const MAX_VALUE = 4000;
const MAX_TEXT = 200;
const DEFAULT_USER_FIELD = "username";
const DEFAULT_PASS_FIELD = "password";
/** Headers a scan must not replace: they'd break or misroute every request. */
const BLOCKED_HEADERS = new Set(["host", "content-length", "transfer-encoding", "connection", "upgrade", "te", "expect"]);

// An HTTP header name. Matches: "Authorization", "X-Api-Key". Rejects: "Bad Header", "a:b".
// https://regex101.com/r/Hn7f3c/1
const HEADER_NAME = /^[A-Za-z0-9-]+$/;
// A form field name. Matches: "email", "user[login]", "j_username". Rejects: "pass word", "a&b=c".
// https://regex101.com/r/5LkJ2v/1
const FIELD_NAME = /^[A-Za-z0-9_.[\]-]+$/;

const EMPTY: LoginSetup = { method: "headers", headers: [], loginUrl: null, userField: DEFAULT_USER_FIELD, passField: DEFAULT_PASS_FIELD, username: "", password: "", loggedInText: "" };

type Checked = { readonly ok: true; readonly login: LoginSetup } | { readonly ok: false; readonly error: string };
const fail = (error: string): Checked => ({ ok: false, error });

/** Reads "Name: value" lines. */
export function parseHeaders(text: string): readonly LoginHeader[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = line.indexOf(":");
      return at < 1 ? { name: line, value: "" } : { name: line.slice(0, at).trim(), value: line.slice(at + 1).trim() };
    });
}

function onHost(text: string, host: string): URL | undefined {
  try {
    const url = new URL(text);
    const web = url.protocol === "https:" || url.protocol === "http:";
    return web && url.hostname === host && !url.username && !url.password ? url : undefined;
  } catch {
    return undefined;
  }
}

function checkHeaders(headers: readonly LoginHeader[]): string | undefined {
  if (!headers.length) return "Add at least one header, like Authorization: Bearer your-token.";
  if (headers.length > MAX_HEADERS) return `Use ${MAX_HEADERS} headers or fewer.`;
  const bad = headers.find((header) => !HEADER_NAME.test(header.name) || !header.value || header.value.length > MAX_VALUE);
  if (bad) return `Write each header as Name: value. "${bad.name.slice(0, MAX_TEXT)}" doesn't fit.`;
  const blocked = headers.find((header) => BLOCKED_HEADERS.has(header.name.toLowerCase()));
  return blocked ? `Scans can't set the ${blocked.name} header.` : undefined;
}

/**
 * Checks a login someone typed. Blank secrets keep the ones saved before (`saved`), so the page never has to show them.
 * The login form must be on the target's own host.
 */
export function checkLogin(input: LoginInput, host: string, saved: LoginSetup | undefined): Checked {
  if (!isLoginMethod(input.method)) return fail("Pick how scans should log in.");
  const keep = saved?.method === input.method ? saved : undefined;
  if (input.method === "headers") {
    const typed = parseHeaders(input.headersText);
    const headers = typed.length ? typed : keep?.headers ?? [];
    const error = checkHeaders(headers);
    return error ? fail(error) : { ok: true, login: { ...EMPTY, method: "headers", headers } };
  }
  const url = onHost(input.loginUrl.trim(), host);
  if (!url) return fail(`The login address must start with https:// or http:// and be on ${host}.`);
  const userField = input.userField.trim() || DEFAULT_USER_FIELD;
  const passField = input.passField.trim() || DEFAULT_PASS_FIELD;
  if (!FIELD_NAME.test(userField) || !FIELD_NAME.test(passField)) return fail("Field names can only use letters, numbers and _ . - [ ].");
  const username = input.username.trim();
  const password = input.password || keep?.password || "";
  if (!username || !password) return fail("Enter the username and password the scan should use.");
  const loggedInText = input.loggedInText.trim();
  if (!loggedInText || loggedInText.length > MAX_TEXT) return fail("Enter some text that only shows when you're logged in, like Log out.");
  return { ok: true, login: { method: "form", headers: [], loginUrl: url.href, userField, passField, username, password, loggedInText } };
}

/** Every secret in a login, to scrub from anything a scan writes. */
export const loginSecrets = (login: LoginSetup | undefined): readonly string[] =>
  login ? [...login.headers.map((header) => header.value), login.password].filter((secret) => secret.length > 0) : [];

const HIDDEN = "[hidden]";

/** Replaces every secret in the text with [hidden]. */
export const redact = (text: string, secrets: readonly string[]): string => secrets.reduce((out, secret) => out.split(secret).join(HIDDEN), text);
