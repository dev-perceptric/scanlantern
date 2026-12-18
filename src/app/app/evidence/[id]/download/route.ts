import { audit, canManage, requireWorkspace } from "@/lib/auth";
import { getPack } from "@/lib/evidence";
import { packDownload } from "@/lib/evidence-file";
import { looksLikeId } from "@/lib/queries";

type Params = Promise<{ readonly id: string }>;

const FORBIDDEN = 403;

/** Downloads a finished evidence pack. Owners and admins only, like making one. */
export async function GET(_request: Request, { params }: { readonly params: Params }): Promise<Response> {
  const { user, workspace } = await requireWorkspace();
  if (!canManage(workspace)) return new Response("Only owners and admins can download evidence packs.", { status: FORBIDDEN });
  const { id } = await params;
  const pack = looksLikeId(id) ? await getPack(workspace.id, id) : undefined;
  const response = await packDownload(pack);
  if (response.ok && pack) await audit(workspace.id, user.id, "evidence.download", { start: pack.period.start, end: pack.period.end });
  return response;
}
