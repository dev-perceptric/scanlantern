// GET /api/v1/evidence/:id/download streams the pack's ZIP. 410 once it has expired.
import { audit } from "@/lib/auth";
import { getPack } from "@/lib/evidence";
import { packDownload } from "@/lib/evidence-file";
import { authenticate } from "@/lib/public-api";
import { looksLikeId } from "@/lib/queries";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<Response> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const { id } = await params;
  const pack = looksLikeId(id) ? await getPack(caller.workspaceId, id) : undefined;
  const response = await packDownload(pack);
  if (response.ok && pack) await audit(caller.workspaceId, caller.userId, "evidence.download", { id: pack.id, key: caller.keyId });
  return response;
}
