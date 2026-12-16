import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PrintButton } from "@/components/app/PrintButton";
import { ReportView } from "@/components/report/ReportView";
import { sql } from "@/lib/db";
import { brandFor, findLink, reportData } from "@/lib/reports";

type Params = Promise<{ readonly token: string }>;
type Query = Promise<Record<string, string | string[] | undefined>>;

/** Share links are private to whoever has them: no search engines, no referrer to other sites. */
export const metadata: Metadata = { title: { absolute: "Security report" }, robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A live report anyone with the link can read, until the link ends or is revoked. "?print=1" is how the worker makes the PDF. */
export default async function SharedReport({ params, searchParams }: { readonly params: Params; readonly searchParams: Query }): Promise<ReactNode> {
  const { token } = await params;
  const printing = (await searchParams).print === "1";
  const link = await findLink(token);
  if (!link) notFound();
  const [workspace] = await sql`select name from workspaces where id = ${link.workspaceId}`;
  const [data, brand] = await Promise.all([reportData(link.workspaceId, String(workspace?.name ?? ""), link), brandFor(link.workspaceId)]);
  const ends = link.expiresAt.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
  return (
    <main data-theme="light" className={printing ? "bg-white" : "min-h-screen bg-bg-5 px-4 py-10"}>
      <ReportView
        data={data}
        brand={brand}
        actions={
          printing ? undefined : (
            <>
              <p className="mr-auto self-center text-sm text-fg-4">Live report, updated after each scan. This link works until {ends}.</p>
              <PrintButton />
            </>
          )
        }
      />
    </main>
  );
}
