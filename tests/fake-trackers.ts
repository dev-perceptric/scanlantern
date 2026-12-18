// In-memory Jira, Linear and GitHub for tests. Swap globalThis.fetch for fakeFetch and no real tracker is called.

export interface FakeIssue {
  readonly id: string;
  readonly key: string;
  title: string;
  body: string;
  done: boolean;
  readonly comments: string[];
}

const OK = 200;
const CREATED = 201;
const NO_CONTENT = 204;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const NOT_FOUND_STATUS = 404;
const TOO_MANY = 429;
const DONE_POSITION = 3;

type Reply = { readonly status: number; readonly body?: unknown; readonly headers?: Readonly<Record<string, string>> };

const ok = (body: unknown, status = OK): Reply => ({ status, body });
const NOT_FOUND: Reply = { status: NOT_FOUND_STATUS, body: { message: "Not Found", errorMessages: ["Issue does not exist"] } };

/** One fake tracker's state. Tests flip `revoked`, `rateLimited` or delete issues to see how the queue reacts. */
export class FakeTrackers {
  readonly issues = new Map<string, FakeIssue>();
  revoked = false;
  rateLimited = false;
  /** Jira: whether the workflow has a transition into the done category. */
  jiraHasDone = true;
  /** Jira: required fields on the create screen we can't fill. */
  jiraRequired: readonly string[] = [];
  calls = 0;
  private next = 1;

  private add(prefix: string, title: string, body: string): FakeIssue {
    const number = this.next++;
    const issue: FakeIssue = { id: String(number), key: `${prefix}${number}`, title, body, done: false, comments: [] };
    this.issues.set(issue.id, issue);
    return issue;
  }

  /** The fetch to install as globalThis.fetch. */
  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    this.calls += 1;
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const method = init?.method ?? "GET";
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    const reply = this.route(url, method, body);
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json", ...reply.headers } });
  };

  private route(url: URL, method: string, body: unknown): Reply {
    if (this.rateLimited) return { status: TOO_MANY, body: { message: "slow down" }, headers: { "retry-after": "30" } };
    if (url.hostname === "api.github.com") return this.github(url.pathname, method, body);
    if (url.hostname === "api.linear.app") return this.linear(body);
    return this.jira(url, method, body);
  }

  // ---------- GitHub ----------

  private github(path: string, method: string, body: unknown): Reply {
    if (this.revoked) return { status: UNAUTHORIZED, body: { message: "Bad credentials" } };
    const data = body as Record<string, string>; // test bodies are JSON objects
    if (path === "/user/repos") return ok([{ full_name: "acme/web", has_issues: true }, { full_name: "acme/old", has_issues: true, archived: true }]);
    const parts = path.split("/");
    if (path === "/repos/acme/web/issues" && method === "POST") {
      const issue = this.add("", data.title, data.body);
      return ok({ number: Number(issue.id), html_url: `https://github.com/acme/web/issues/${issue.id}` }, CREATED);
    }
    const issue = this.issues.get(parts[5] ?? "");
    if (!issue || !path.startsWith("/repos/acme/web/issues/")) return NOT_FOUND;
    if (parts[6] === "comments") {
      issue.comments.push(data.body);
      return ok({}, CREATED);
    }
    if (method === "PATCH") issue.done = data.state === "closed";
    return ok({ number: Number(issue.id), state: issue.done ? "closed" : "open" });
  }

  // ---------- Linear ----------

  private linear(body: unknown): Reply {
    if (this.revoked) return { status: BAD_REQUEST, body: { errors: [{ message: "Authentication required", extensions: { code: "AUTHENTICATION_ERROR" } }] } };
    const { query, variables } = body as { query: string; variables: Record<string, Record<string, string> & { id?: string }> }; // GraphQL request shape
    const vars = variables as Record<string, unknown>;
    const input = (vars.input ?? {}) as Record<string, string>; // GraphQL input object
    const issue = this.issues.get(String(vars.id ?? input.issueId ?? ""));
    const missing: Reply = ok({ data: null, errors: [{ message: "Entity not found: Issue" }] });
    if (query.includes("teams(")) return ok({ data: { teams: { nodes: [{ id: "team-1", name: "Platform", key: "PLA" }] } } });
    if (query.includes("issueCreate")) {
      const made = this.add("PLA-", input.title, input.description);
      return ok({ data: { issueCreate: { success: true, issue: { id: made.id, identifier: made.key, url: `https://linear.app/acme/issue/${made.key}` } } } });
    }
    if (!issue) return missing;
    if (query.includes("commentCreate")) {
      issue.comments.push(input.body);
      return ok({ data: { commentCreate: { success: true } } });
    }
    if (query.includes("states")) return ok({ data: { issue: { team: { states: { nodes: [{ id: "s-done", type: "completed", position: DONE_POSITION }, { id: "s-todo", type: "unstarted", position: 1 }] } } } } });
    if (query.includes("issueUpdate")) {
      issue.done = input.stateId === "s-done";
      return ok({ data: { issueUpdate: { success: true } } });
    }
    return ok({ data: { issue: { state: { type: issue.done ? "completed" : "unstarted" } } } });
  }

  // ---------- Jira ----------

  private jira(url: URL, method: string, body: unknown): Reply {
    if (this.revoked) return { status: UNAUTHORIZED, body: { errorMessages: ["Client must be authenticated to access this resource."] } };
    const path = url.pathname;
    const data = body as Record<string, Record<string, unknown>>; // Jira request bodies
    if (path === "/rest/api/3/project/search") return ok({ values: [{ key: "SEC", name: "Security" }] });
    if (path === "/rest/api/3/issue/createmeta/SEC/issuetypes") return ok({ issueTypes: [{ id: "10001", name: "Bug" }, { id: "10002", name: "Sub-task", subtask: true }] });
    if (path === "/rest/api/3/issue/createmeta/SEC/issuetypes/10001") {
      return ok({ fields: [{ fieldId: "summary", name: "Summary", required: true }, ...this.jiraRequired.map((name) => ({ fieldId: name, name, required: true, hasDefaultValue: false }))] });
    }
    if (path === "/rest/api/3/issue" && method === "POST") {
      if (this.jiraRequired.length) return { status: BAD_REQUEST, body: { errors: { [this.jiraRequired[0]]: "is required" } } };
      const fields = data.fields as Record<string, unknown>;
      const made = this.add("SEC-", String(fields.summary), JSON.stringify(fields.description));
      return ok({ id: made.id, key: made.key }, CREATED);
    }
    const parts = path.split("/");
    const issue = this.issues.get(parts[5] ?? "");
    if (!issue) return NOT_FOUND;
    if (parts[6] === "comment") {
      issue.comments.push(JSON.stringify(data.body));
      return ok({}, CREATED);
    }
    if (parts[6] === "transitions" && method === "GET") {
      const toDone = this.jiraHasDone ? [{ id: "31", to: { statusCategory: { key: "done" } } }] : [];
      return ok({ transitions: [{ id: "11", to: { statusCategory: { key: "new" } } }, ...toDone] });
    }
    if (parts[6] === "transitions") {
      issue.done = data.transition.id === "31";
      return { status: NO_CONTENT };
    }
    return ok({ id: issue.id, fields: { status: { statusCategory: { key: issue.done ? "done" : "new" } } } });
  }
}
