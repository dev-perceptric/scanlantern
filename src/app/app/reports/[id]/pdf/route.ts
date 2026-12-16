import { requireWorkspace } from "@/lib/auth";
import { sql } from "@/lib/db";
import { looksLikeId } from "@/lib/queries";
import { pdfFileName } from "@/lib/reports";

type Params = Promise<{ readonly id: string }>;

const NOT_FOUND = 404;


/** A finished PDF report, for members of its workspace. */
export async function GET(_request: Request, { params }: { readonly params: Params }): Promise<Response> {
  const { workspace } = await requireWorkspace();
  const { id } = await params;
  if (!looksLikeId(id)) return new Response("Not found", { status: NOT_FOUND });
  const [row] = await sql`select title, pdf from reports where id = ${id} and workspace_id = ${workspace.id} and status = 'done'`;
  if (!row?.pdf) return new Response("Not found", { status: NOT_FOUND });
  return new Response(new Uint8Array(row.pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${pdfFileName(String(row.title))}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
