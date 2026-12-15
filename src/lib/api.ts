// The API a target can have scanned: an OpenAPI/Swagger definition or a GraphQL endpoint, and the checks on it.

export const API_KINDS = ["openapi", "graphql"] as const;
export type ApiKind = (typeof API_KINDS)[number];

export const API_KIND_LABEL: Readonly<Record<ApiKind, string>> = { openapi: "OpenAPI / Swagger", graphql: "GraphQL" };

export const isApiKind = (value: string): value is ApiKind => (API_KINDS as readonly string[]).includes(value);

export interface ApiSetup {
  readonly kind: ApiKind;
  /** Where ZAP downloads the definition or schema from. */
  readonly definitionUrl: string | null;
  /** An uploaded definition or schema. Used instead of the link when both are set. */
  readonly definitionFile: string | null;
  /** Where every request goes: the API's base address, or the GraphQL endpoint. Always on the target's host. */
  readonly baseUrl: string;
}

export interface ApiInput {
  readonly kind: string;
  readonly definitionUrl: string;
  readonly fileText: string;
  readonly baseUrl: string;
}

export const MAX_API_FILE_BYTES = 2_000_000;
const DEFAULT_PATH: Readonly<Record<ApiKind, string>> = { openapi: "/", graphql: "/graphql" };
const FILE_MARKERS: Readonly<Record<ApiKind, readonly string[]>> = { openapi: ["openapi", "swagger"], graphql: ["type ", "schema"] };

type Checked = { readonly ok: true; readonly setup: ApiSetup } | { readonly ok: false; readonly error: string };

function webUrl(text: string): URL | undefined {
  try {
    const url = new URL(text);
    const plain = !url.username && !url.password;
    return (url.protocol === "https:" || url.protocol === "http:") && plain ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Checks what someone typed for a target's API. The base address must be on the target's own host. */
export function checkApiSetup(input: ApiInput, host: string): Checked {
  if (!isApiKind(input.kind)) return { ok: false, error: "Pick OpenAPI or GraphQL." };
  const kind = input.kind;
  const base = webUrl(input.baseUrl.trim() || `https://${host}${DEFAULT_PATH[kind]}`);
  if (!base) return { ok: false, error: "The API address must start with https:// or http://." };
  if (base.hostname !== host) return { ok: false, error: `The API address must be on ${host}. Add other hosts as their own targets.` };
  const linkText = input.definitionUrl.trim();
  const link = linkText ? webUrl(linkText) : undefined;
  if (linkText && !link) return { ok: false, error: "The definition link must start with https:// or http://." };
  const file = input.fileText.trim();
  if (Buffer.byteLength(file) > MAX_API_FILE_BYTES) return { ok: false, error: "The file is too big. The limit is 2 MB." };
  if (file && !FILE_MARKERS[kind].some((marker) => file.toLowerCase().includes(marker))) {
    return { ok: false, error: kind === "openapi" ? "That file doesn't look like an OpenAPI or Swagger definition." : "That file doesn't look like a GraphQL schema." };
  }
  if (kind === "openapi" && !file && !link) return { ok: false, error: "Give a link to your OpenAPI definition or upload the file." };
  return { ok: true, setup: { kind, definitionUrl: link?.href ?? null, definitionFile: file || null, baseUrl: base.href } };
}
