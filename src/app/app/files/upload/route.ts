// POST /app/files/upload: the in-app file upload. Uses the login session, so it lives outside /api.
import { NextResponse } from "next/server";
import { audit, canEdit, getSession, rateLimit, workspaceFor } from "@/lib/auth";
import { cleanName, createFileScan, fileQuota, getFileScan, maxBytes, runFileScan } from "@/lib/file-scans";
import { planFor } from "@/lib/plans";

const STATUS_BAD = 400;
const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_TOO_LARGE = 413;
const STATUS_TOO_MANY = 429;
const UPLOADS_PER_MINUTE = 20;
const MINUTE = 60;

const refuse = (status: number, error: string): NextResponse => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Only our own pages may post here. Stops other sites from using a logged-in browser to spend scans. */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return Boolean(origin && host && URL.canParse(origin) && new URL(origin).host === host);
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!sameOrigin(request)) return refuse(STATUS_FORBIDDEN, "Upload from the ScanLantern app.");
  const session = await getSession();
  if (!session || session.pending2fa) return refuse(STATUS_UNAUTHORIZED, "Log in again, then try the upload.");
  const workspace = await workspaceFor(session.user.id, session.workspaceId);
  if (!workspace || !canEdit(workspace)) return refuse(STATUS_FORBIDDEN, "Viewers can't scan files. Ask an admin for a member role.");
  if (!(await rateLimit(`files:${session.user.id}`, UPLOADS_PER_MINUTE, MINUTE))) return refuse(STATUS_TOO_MANY, "That's a lot of uploads. Wait a minute and try again.");
  const plan = planFor(workspace.plan);
  const quota = await fileQuota(workspace.id, plan);
  if (quota.used >= quota.limit) return refuse(STATUS_TOO_MANY, `You used all ${quota.limit.toLocaleString("en-US")} file scans for this month.`);
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return refuse(STATUS_BAD, "Pick a file to scan.");
  if (file.size > maxBytes(plan)) return refuse(STATUS_TOO_LARGE, `Files can be up to ${plan.fileMb} MB on the ${plan.name} plan.`);
  const name = cleanName(file.name) || "upload";
  const id = await createFileScan({ workspaceId: workspace.id, source: "app", fileName: name, userId: session.user.id });
  await runFileScan(id, new Uint8Array(await file.arrayBuffer()), name);
  const scan = await getFileScan(workspace.id, id);
  await audit(workspace.id, session.user.id, "file.scan", { id, verdict: scan?.verdict ?? null });
  return NextResponse.json({ id, status: scan?.status ?? "failed", error: scan?.error ?? null }, { headers: { "Cache-Control": "no-store" } });
}
