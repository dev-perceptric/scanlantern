import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CircleAlert, Cpu, Globe, KeyRound, Network, Plus } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { PageTitle } from "@/components/app/PageTitle";
import { ButtonLink, Empty, GradeBadge, panelClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { planFor, SCHEDULE_LABEL } from "@/lib/plans";
import { listTargets } from "@/lib/queries";
import { familyTargetCount } from "@/lib/teams";

export const metadata: Metadata = { title: "Targets" };

export default async function TargetsPage(): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const [targets, used] = await Promise.all([listTargets(workspace.id), familyTargetCount(workspace.id)]);
  const plan = planFor(workspace.plan);
  const shared = used !== targets.length;
  return (
    <>
      <PageTitle title="Targets" icon={PAGE_ICON.targets} action={<ButtonLink href="/app/targets/new" icon={Plus}>Add a target</ButtonLink>}>
        {used} of {plan.maxTargets} used on the {plan.name} plan{shared ? `, counting all your client workspaces. ${targets.length} in this one` : ""}.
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
                    <span className="flex flex-wrap items-center gap-3">
                      <Link href={`/app/targets/${target.id}`} className="inline-flex items-center gap-2.5 text-fg-1">
                        {target.agentId ? <Network size={16} className="text-fg-4" aria-hidden="true" /> : <Globe size={16} className="text-fg-4" aria-hidden="true" />}
                        {target.host}
                      </Link>
                      {target.agentId ? <span className="sl-chip"><Cpu aria-hidden="true" />Via {target.agentName}</span> : null}
                      {target.verifiedAt ? null : <span className="sl-chip sl-chip--lamp"><KeyRound aria-hidden="true" />Needs proof</span>}
                      {target.verifyLapsed ? <span className="sl-chip sl-chip--critical"><CircleAlert aria-hidden="true" />Proof missing</span> : null}
                    </span>
                  </td>
                  <td className="sl-num">{target.openSeverities.length}</td>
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
        <Empty title="No targets yet" icon={Globe}>
          <p>Add a domain or server you own to start scanning it.</p>
          <div className="mt-6">
            <ButtonLink href="/app/targets/new" icon={Plus}>Add a target</ButtonLink>
          </div>
        </Empty>
      )}
    </>
  );
}
