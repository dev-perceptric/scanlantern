import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Award, CalendarClock, CircleAlert, Clock, Cpu, Globe, KeyRound, Network, Plus, ShieldAlert } from "lucide-react";
import { Cell, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { PageTitle } from "@/components/app/PageTitle";
import { ButtonLink, Empty, GradeBadge, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { planFor, SCHEDULE_LABEL } from "@/lib/plans";
import { listTargets } from "@/lib/queries";
import { familyTargetCount } from "@/lib/teams";

export const metadata: Metadata = { title: "Targets" };

const COLUMNS: readonly Column[] = [
  { label: "Grade", icon: Award, align: "center", width: "80px" },
  { label: "Host", icon: Globe },
  { label: "Open findings", icon: ShieldAlert, align: "right", width: "140px" },
  { label: "Schedule", icon: CalendarClock, width: "150px" },
  { label: "Last scan", icon: Clock, width: "130px" },
];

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
        <Sheet columns={COLUMNS} label="Targets" minWidth="640px">
          {targets.map((target) => (
            <tr key={target.id}>
              <Cell align="center">
                <GradeBadge grade={target.grade} />
              </Cell>
              <TitleCell href={`/app/targets/${target.id}`} icon={target.agentId ? Network : Globe}>
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[13px]">{target.host}</span>
                  {target.agentId ? <span className="sl-chip"><Cpu aria-hidden="true" />Via {target.agentName}</span> : null}
                  {target.verifiedAt ? null : <span className="sl-chip sl-chip--lamp"><KeyRound aria-hidden="true" />Needs proof</span>}
                  {target.verifyLapsed ? <span className="sl-chip sl-chip--critical"><CircleAlert aria-hidden="true" />Proof missing</span> : null}
                </span>
              </TitleCell>
              <Cell num>{target.openSeverities.length}</Cell>
              <Cell>
                <Link href="/app/schedules" className="text-fg-3 hover:text-fg-1">
                  {SCHEDULE_LABEL[target.schedule]}
                </Link>
              </Cell>
              <Cell muted>{timeAgo(target.lastScanAt)}</Cell>
            </tr>
          ))}
        </Sheet>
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
