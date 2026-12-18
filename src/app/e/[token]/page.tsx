import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { EvidenceSummary } from "@/components/report/EvidenceSummary";
import { sha256 } from "@/lib/crypto";
import { sql } from "@/lib/db";
import type { PackSummary } from "@/lib/evidence";
import { brandFor } from "@/lib/reports";

type Params = Promise<{ readonly token: string }>;

/** Tokens are 43 characters; anything far longer is junk. */
const MAX_TOKEN = 200;

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "Security scanning evidence" }, robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * The summary page of an evidence pack, printed to PDF by the worker. It opens only with the one-time token the worker
 * set while that pack is being built; the token is cleared right after printing.
 */
export default async function EvidencePrint({ params }: { readonly params: Params }): Promise<ReactNode> {
  const { token } = await params;
  if (!token || token.length > MAX_TOKEN) notFound();
  const [row] = await sql`select workspace_id, summary from evidence_packs where render_token = ${sha256(token)} and status = 'building' and summary is not null`;
  if (!row) notFound();
  const brand = await brandFor(String(row.workspace_id));
  // The worker wrote this JSON from a PackSummary a moment ago.
  const summary = row.summary as PackSummary;
  return (
    <main data-theme="light" className="bg-white">
      <EvidenceSummary summary={summary} brand={brand} />
    </main>
  );
}
