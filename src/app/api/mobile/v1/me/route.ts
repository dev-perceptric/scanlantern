// GET /api/mobile/v1/me: the person, and every workspace they can open with its score.
import type { NextResponse } from "next/server";
import { workspacesFor } from "@/lib/auth";
import { mobileSession } from "@/lib/mobile-api";
import { workspaceList } from "@/lib/mobile-data";
import { ok } from "@/lib/public-api";

export async function GET(request: Request): Promise<NextResponse> {
  const session = await mobileSession(request);
  if (!("user" in session)) return session;
  return ok({ user: { email: session.user.email, name: session.user.name }, workspaces: await workspaceList(await workspacesFor(session.user.id)) });
}
