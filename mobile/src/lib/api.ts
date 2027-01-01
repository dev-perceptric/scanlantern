// Talks to /api/mobile/v1. No React Native code here, so tests can run it.

interface ApiSetup {
  readonly baseUrl: string;
  readonly fetch: typeof fetch;
  readonly token: () => string | null;
  readonly workspaceId: () => string | null;
  /** The server no longer knows this login. */
  readonly onLoggedOut: () => void;
}

interface CallOptions {
  readonly method?: "GET" | "POST" | "PUT" | "DELETE";
  readonly body?: unknown;
  /** Used instead of the saved token, for the two-factor step. */
  readonly token?: string;
  readonly workspaceId?: string;
}

export type Api = <T>(path: string, options?: CallOptions) => Promise<T>;

const TIMEOUT_MS = 20_000;
const LOGGED_OUT_CODE = "unauthorized";

/** A failed call, with a message that is fine to show to people. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    /** True when the phone couldn't reach the server at all. */
    readonly offline: boolean,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === "object" && value !== null;

function serverError(body: unknown, status: number): ApiError {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const message = typeof error.message === "string" ? error.message : "ScanLantern didn't answer properly. Try again in a minute.";
  return new ApiError(message, typeof error.code === "string" ? error.code : "bad_answer", status, false);
}

export function createApi(setup: ApiSetup): Api {
  return async <T>(path: string, options: CallOptions = {}): Promise<T> => {
    const token = options.token ?? setup.token();
    const workspaceId = options.workspaceId ?? setup.workspaceId();
    const headers: Record<string, string> = { accept: "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    if (workspaceId) headers["x-sl-workspace"] = workspaceId;
    if (options.body !== undefined) headers["content-type"] = "application/json";
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const response = await setup
        .fetch(`${setup.baseUrl}/api/mobile/v1${path}`, { method: options.method ?? "GET", headers, signal: abort.signal, body: options.body === undefined ? undefined : JSON.stringify(options.body) })
        .catch((): never => {
          throw new ApiError("You're offline, or ScanLantern can't be reached. Check your connection and try again.", "offline", 0, true);
        });
      const body: unknown = await response.json().catch(() => null);
      if (response.ok && body !== null) return body as T; // the contract test checks these shapes against the server
      const error = serverError(body, response.status);
      if (error.code === LOGGED_OUT_CODE && token) setup.onLoggedOut();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };
}
