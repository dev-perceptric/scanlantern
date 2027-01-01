// Where a tapped alert goes. The data comes from outside the app, so only known screens and real ids are followed.

export interface PushTarget {
  /** The workspace to switch to first, if any. */
  readonly workspaceId: string | null;
  readonly path: string;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const JUST_OPEN: PushTarget = { workspaceId: null, path: "/" };

export function routeForPush(data: unknown): PushTarget {
  if (typeof data !== "object" || data === null) return JUST_OPEN;
  const { workspace_id: workspaceId, finding_id: findingId, screen } = data as Readonly<Record<string, unknown>>; // each field is checked below
  if (screen === "workspaces") return { workspaceId: null, path: "/workspaces" };
  if (!isId(workspaceId)) return JUST_OPEN;
  if (isId(findingId)) return { workspaceId, path: `/finding/${findingId}` };
  return screen === "findings" ? { workspaceId, path: "/findings" } : JUST_OPEN;
}
