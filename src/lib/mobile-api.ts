// The checks every phone request goes through: who is calling, how often, which workspace, and what they may do there.
import type { NextResponse } from "next/server";
import { rateLimit } from "./auth";
import { MINUTE_SECONDS, REQUESTS_PER_MINUTE, HTTP, apiError } from "./public-api";
import { readMobileSession, type MobileSession } from "./mobile-session";

const BEARER = "bearer ";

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
