import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/app/PageTitle";
import { ButtonLink, Empty, GradeBadge, panelClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { planFor, SCHEDULE_LABEL } from "@/lib/plans";
import { listTargets } from "@/lib/queries";

export const metadata: Metadata = { title: "Targets" };

export default async function TargetsPage(): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const targets = await listTargets(workspace.id);
  const plan = planFor(workspace.plan);
  return (
    <>
      <PageTitle title="Targets" action={<ButtonLink href="/app/targets/new">Add a target</ButtonLink>}>
        {targets.length} of {plan.maxTargets} used on the {plan.name} plan.
      </PageTitle>
      {targets.length ? (
        <div className={`overflow-x-auto ${panelClass}`}>
          <table className="sl-table min-w-[560px]">
            <thead>
              <tr>
                <th>Grade</th>
                <th>Host</th>
                <th>Open problems</th>
                <th>Schedule</th>
                <th>Last scan</th>
              </tr>
            </thead>
            <tbody>
              {targets.map((target) => (
                <tr key={target.id}>
                  <td>
                    <GradeBadge grade={target.grade} />
                  </td>
                  <td className="sl-cell-host">
                    <Link href={`/app/targets/${target.id}`} className="text-fg-1">
                      {target.host}
                    </Link>
                    {target.agentId ? <span className="sl-chip ml-3">Network via {target.agentName}</span> : null}
                    {target.verifiedAt ? null : <span className="sl-chip sl-chip--lamp ml-3">Needs proof</span>}
                    {target.verifyLapsed ? <span className="sl-chip sl-chip--critical ml-3">Proof missing</span> : null}
                  </td>
                  <td className="tabular-nums">{target.openSeverities.length}</td>
                  <td>
                    <Link href="/app/schedules" className="text-fg-3">
                      {SCHEDULE_LABEL[target.schedule]}
                    </Link>
                  </td>
                  <td className="text-fg-4">{timeAgo(target.lastScanAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No targets yet">
          <p>Add a domain or server you own to start scanning it.</p>
        </Empty>
      )}
    </>
  );
}
