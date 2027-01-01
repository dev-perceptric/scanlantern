// The checks every phone request goes through: who is calling, how often, which workspace, and what they may do there.
import type { NextResponse } from "next/server";
import { canEdit, rateLimit, workspacesFor, type Workspace } from "./auth";
import { readMobileSession, requestIp, type MobileSession } from "./mobile-session";
import { planFor, type Plan } from "./plans";
import { HTTP, MINUTE_SECONDS, REQUESTS_PER_MINUTE, apiError } from "./public-api";
import { SUSPENDED_TEXT } from "./scans";

const BEARER = "bearer ";
const WORKSPACE_HEADER = "x-sl-workspace";

export const logInAgain = (): NextResponse => apiError(HTTP.unauthorized, "unauthorized", "Please log in again.");

/** The phone's session, or the error to send. Only the two-factor and logout routes accept one that still waits for its code. */
export async function mobileSession(request: Request, allowPending = false): Promise<MobileSession | NextResponse> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith(BEARER) ? header.slice(BEARER.length).trim() : "";
  const session = await readMobileSession(token);
  if (!session) return logInAgain();
  if (session.pending2fa && !allowPending) return apiError(HTTP.unauthorized, "code_required", "Enter your six-digit code to finish logging in.");
  if (!(await rateLimit(`mobile:${session.id}`, REQUESTS_PER_MINUTE, MINUTE_SECONDS))) return apiError(HTTP.tooMany, "rate_limited", "That's a lot of requests. Wait a minute and try again.");
  return session;
}

export interface MobileCaller {
  readonly session: MobileSession;
  readonly workspace: Workspace;
  readonly plan: Plan;
  readonly ip: string;
}

/**
 * The person and the workspace they picked, or the error to send. Access is looked up on every request, so someone removed from a team is out at once.
 * Every plan may use the app. Staff get nothing extra here: they see only workspaces they belong to.
 */
export async function mobileCaller(request: Request, need: "read" | "write"): Promise<MobileCaller | NextResponse> {
  const session = await mobileSession(request);
  if (!("user" in session)) return session;
  const picked = request.headers.get(WORKSPACE_HEADER);
  if (!picked) return apiError(HTTP.badRequest, "workspace_required", "Pick a workspace first.");
  const workspace = (await workspacesFor(session.user.id)).find((item) => item.id === picked);
  if (!workspace) return apiError(HTTP.notFound, "not_found", "You can't open that workspace. Pick another one.");
  if (need === "write" && workspace.suspended) return apiError(HTTP.forbidden, "workspace_suspended", SUSPENDED_TEXT);
  if (need === "write" && !canEdit(workspace)) return apiError(HTTP.forbidden, "view_only", "Your role can only view this workspace.");
  return { session, workspace, plan: planFor(workspace.plan), ip: requestIp(request) };
}
