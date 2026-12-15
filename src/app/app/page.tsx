import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/app/PageTitle";
import { SeverityCounts } from "@/components/app/SeverityCounts";
import { ButtonLink, Empty, GradeBadge, SectionTitle, rowLinkClass, rowsClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { GRADE_TEXT, gradeFor } from "@/lib/grade";
import { listScans, listTargets, recentSubdomains } from "@/lib/queries";
import { ScanStatus } from "@/components/app/ScanStatus";

export const metadata: Metadata = { title: "Overview" };

const RECENT_SCANS = 6;

export default async function Overview(): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const [targets, scans, subdomains] = await Promise.all([listTargets(workspace.id), listScans(workspace.id, undefined, RECENT_SCANS), recentSubdomains(workspace.id)]);
  if (!targets.length) {
    return (
      <>
        <PageTitle title="Welcome to ScanLantern" />
        <Empty title="Add your first target to start">
          <p>A target is a domain or server you own, like yourcompany.com.</p>
          <div className="mt-6">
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
      <section className="flex items-center gap-6">
        <GradeBadge grade={grade} size="lg" />
        <div>
          <p className="title-3 text-fg-1">{GRADE_TEXT[grade]}</p>
          <p className="mt-2 text-fg-3">
            {open.length} open problem{open.length === 1 ? "" : "s"} across {targets.length} target{targets.length === 1 ? "" : "s"}.
          </p>
        </div>
      </section>
      <section className="mt-6">
        <SeverityCounts severities={open} />
      </section>
      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section>
          <SectionTitle>Targets</SectionTitle>
          <ul className={rowsClass}>
            {targets.map((target) => (
              <li key={target.id}>
                <Link href={`/app/targets/${target.id}`} className={`flex items-center gap-4 px-4 py-3 ${rowLinkClass}`}>
                  <GradeBadge grade={target.grade} />
                  <span className="flex-1 truncate font-mono text-sm text-fg-1">{target.host}</span>
                  <span className="text-sm text-fg-4">{target.verifiedAt ? `Scanned ${timeAgo(target.lastScanAt)}` : "Not verified"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <SectionTitle>Recent scans</SectionTitle>
          {scans.length ? (
            <ul className={rowsClass}>
              {scans.map((scan) => (
                <li key={scan.id}>
                  <Link href={`/app/scans/${scan.id}`} className={`flex items-center gap-4 px-4 py-3.5 ${rowLinkClass}`}>
                    <span className="flex-1 truncate font-mono text-sm text-fg-1">{scan.host}</span>
                    <ScanStatus status={scan.status} />
                    <span className="w-28 text-right text-sm text-fg-4">{timeAgo(scan.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No scans yet" />
          )}
        </section>
      </div>
      {subdomains.live ? (
        <section className="mt-10">
          <div className="flex items-baseline justify-between">
            <SectionTitle>Subdomains found</SectionTitle>
            <p className="mb-3 text-sm text-fg-4">{subdomains.live} live</p>
          </div>
          <ul className={`grid sm:grid-cols-2 ${rowsClass} divide-y-0`}>
            {subdomains.rows.map((item) => (
              <li key={item.id} className="shadow-[0_1px_0_var(--bg-6)]">
                <Link href={`/app/targets/${item.targetId}#subdomains`} className={`flex items-center gap-3 px-4 py-3 ${rowLinkClass}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-sm text-fg-1">{item.host}</span>
                    <span className="block truncate text-xs text-fg-4">
                      Under {item.rootHost}
                      {item.watchedTargetId ? ", watched" : ""}
                    </span>
                  </span>
                  {item.isNew ? <span className="sl-chip sl-chip--lamp">New</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
