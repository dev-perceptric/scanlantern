import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/app/PageTitle";
import { ButtonLink, Empty, GradeBadge, timeAgo } from "@/components/ui";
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
        <div className="overflow-x-auto rounded-lg bg-white">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-line text-slate">
              <tr>
                <th className="px-4 py-3 font-semibold">Grade</th>
                <th className="px-4 py-3 font-semibold">Host</th>
                <th className="px-4 py-3 font-semibold">Open problems</th>
                <th className="px-4 py-3 font-semibold">Schedule</th>
                <th className="px-4 py-3 font-semibold">Last scan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {targets.map((target) => (
                <tr key={target.id} className="hover:bg-paper">
                  <td className="px-4 py-3">
                    <GradeBadge grade={target.grade} />
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/app/targets/${target.id}`} className="font-semibold hover:underline">
                      {target.host}
                    </Link>
                    {target.verifiedAt ? null : <span className="ml-2 rounded bg-lamp-soft px-2 py-0.5 text-xs">Needs proof</span>}
                    {target.verifyLapsed ? <span className="ml-2 rounded bg-red-100 px-2 py-0.5 text-xs text-red-800">Proof missing</span> : null}
                  </td>
                  <td className="px-4 py-3">{target.openSeverities.length}</td>
                  <td className="px-4 py-3">{SCHEDULE_LABEL[target.schedule]}</td>
                  <td className="px-4 py-3 text-slate">{timeAgo(target.lastScanAt)}</td>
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
