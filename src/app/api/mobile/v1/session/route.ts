// POST /api/mobile/v1/session logs in with { email, password }. DELETE logs out.
import type { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/lib/auth";
import { checkPassword } from "@/lib/credentials";
import { mobileSession } from "@/lib/mobile-api";
import { endMobileSession, requestIp, startMobileSession } from "@/lib/mobile-session";
import { HTTP, apiError, jsonBody, ok } from "@/lib/public-api";

const MAX_EMAIL = 120;
const MAX_PASSWORD = 200;
const LogIn = z.object({ email: z.string().trim().min(1).max(MAX_EMAIL), password: z.string().min(1).max(MAX_PASSWORD) });

export async function POST(request: Request): Promise<NextResponse> {
  const parsed = LogIn.safeParse(await jsonBody(request));
  if (!parsed.success) return apiError(HTTP.badRequest, "bad_login", "Enter your email and password.");
  const check = await checkPassword(parsed.data.email, parsed.data.password);
  if (!check.ok) {
    return check.reason === "limited"
      ? apiError(HTTP.tooMany, "rate_limited", "Too many tries. Wait 15 minutes and try again.")
      : apiError(HTTP.unauthorized, "mismatch", "That email and password don't match.");
  }
  const ip = requestIp(request);
  const token = await startMobileSession(check.userId, check.totpEnabled, ip, request.headers.get("user-agent") ?? "");
  await audit(null, check.userId, "user.login", { source: "app" }, ip);
  return ok({ token, needs_code: check.totpEnabled });
}

export async function DELETE(request: Request): Promise<NextResponse> {
  const session = await mobileSession(request, true);
  if (!("user" in session)) return session;
  await endMobileSession(session.id);
  return ok({ ok: true });
}
