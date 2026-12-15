import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/app/PageTitle";
import { SeverityCounts } from "@/components/app/SeverityCounts";
import { ButtonLink, Empty, GradeBadge, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { GRADE_TEXT, gradeFor } from "@/lib/grade";
import { listScans, listTargets } from "@/lib/queries";
import { ScanStatus } from "@/components/app/ScanStatus";

export const metadata: Metadata = { title: "Overview" };

const RECENT_SCANS = 6;

export default async function Overview(): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const [targets, scans] = await Promise.all([listTargets(workspace.id), listScans(workspace.id, undefined, RECENT_SCANS)]);
  if (!targets.length) {
    return (
      <>
        <PageTitle title="Welcome to ScanLantern" />
        <Empty title="Add your first target to start">
          <p>A target is a domain or server you own, like yourcompany.com.</p>
          <div className="mt-4">
            <ButtonLink href="/app/targets/new">Add a target</ButtonLink>
          </div>
        </Empty>
      </>
    );
  }
  const open = targets.flatMap((target) => target.openSeverities);
  const grade = gradeFor(open);
  return (
    <>
      <PageTitle title="Overview" action={<ButtonLink href="/app/targets/new">Add a target</ButtonLink>} />
      <section className="flex items-center gap-5 rounded-lg bg-white p-6">
        <GradeBadge grade={grade} size="lg" />
        <div>
          <p className="text-xl font-bold">{GRADE_TEXT[grade]}</p>
          <p className="text-slate">
            {open.length} open problem{open.length === 1 ? "" : "s"} across {targets.length} target{targets.length === 1 ? "" : "s"}.
          </p>
        </div>
      </section>
      <section className="mt-6">
        <SeverityCounts severities={open} />
      </section>
      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 text-lg font-bold">Targets</h2>
          <ul className="divide-y divide-line rounded-lg bg-white">
            {targets.map((target) => (
              <li key={target.id}>
                <Link href={`/app/targets/${target.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper">
                  <GradeBadge grade={target.grade} />
                  <span className="flex-1 truncate font-semibold">{target.host}</span>
                  <span className="text-sm text-slate">{target.verifiedAt ? `Scanned ${timeAgo(target.lastScanAt)}` : "Not verified"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className="mb-3 text-lg font-bold">Recent scans</h2>
          {scans.length ? (
            <ul className="divide-y divide-line rounded-lg bg-white">
              {scans.map((scan) => (
                <li key={scan.id}>
                  <Link href={`/app/scans/${scan.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper">
                    <span className="flex-1 truncate">{scan.host}</span>
                    <ScanStatus status={scan.status} />
                    <span className="w-28 text-right text-sm text-slate">{timeAgo(scan.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No scans yet" />
          )}
        </section>
      </div>
    </>
  );
}
