// GET /api/v1/workspace: the workspace this key belongs to. Handy to test a key.
import type { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { authenticate, ok } from "@/lib/public-api";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const [row] = await sql`select id, name, created_at from workspaces where id = ${caller.workspaceId}`;
  return ok({ id: String(row.id), name: String(row.name), plan: caller.planId, key_access: caller.access, created_at: (row.created_at as Date).toISOString() }); // timestamptz comes back as a Date
}
