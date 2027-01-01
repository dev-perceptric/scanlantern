// POST /api/mobile/v1/session/2fa: { code } finishes a login that needs a two-factor code, and swaps the pending token for a full one.
import type { NextResponse } from "next/server";
import { checkCode } from "@/lib/credentials";
import { logInAgain, mobileSession } from "@/lib/mobile-api";
import { endMobileSession, requestIp, startMobileSession } from "@/lib/mobile-session";
import { HTTP, apiError, jsonBody, ok } from "@/lib/public-api";

export async function POST(request: Request): Promise<NextResponse> {
  const session = await mobileSession(request, true);
  if (!("user" in session)) return session;
  if (!session.pending2fa) return logInAgain();
  const body = await jsonBody(request);
  const result = await checkCode(session.user.id, typeof body?.code === "string" ? body.code : "");
  if (result === "limited") return apiError(HTTP.tooMany, "rate_limited", "Too many wrong codes. Wait 15 minutes.");
  if (result === "wrong") return apiError(HTTP.unauthorized, "bad_code", "That code didn't work. Check the time on your phone and try again.");
  await endMobileSession(session.id);
  const token = await startMobileSession(session.user.id, false, requestIp(request), request.headers.get("user-agent") ?? "");
  return ok({ token, needs_code: false });
}
