import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bug, Cpu, Database, FileScan, HardDrive, HeartPulse, Hourglass, Pause, Play, ServerCog } from "lucide-react";
import { Prop, Props, Section } from "@/components/app/Kit";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Notice, buttonClass, timeAgo } from "@/components/ui";
import { requireAdmin, systemStatus } from "@/lib/admin";
import { setScansPaused } from "../actions";

export const metadata: Metadata = { title: "System" };

const GB = 1_073_741_824;
const PERCENT = 100;
const DISK_WARN = 0.85;
const FEED_OLD_DAYS = 10;
const DAY_MS = 86_400_000;

const gb = (bytes: number): string => `${(bytes / GB).toFixed(1)} GB`;

export default async function AdminSystem({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  await requireAdmin();
  const query = await searchParams;
  const status = await systemStatus();
  const share = status.disk ? status.disk.used / status.disk.total : 0;
  const feedOld = !status.openvasFeed || Date.now() - status.openvasFeed.getTime() > FEED_OLD_DAYS * DAY_MS;
  return (
    <>
      <PageTitle title="System" icon={ServerCog}>
        What the worker last said about itself, and the file scanner's own health check.
      </PageTitle>
      <Flash error={param(query.error)} ok={param(query.ok)} />
      <div className="grid gap-10 lg:grid-cols-2">
        <Section icon={Cpu} title="Scan worker">
          {status.workerLate ? (
            <div className="mb-4">
              <Notice kind="error">The worker hasn't checked in for a few minutes. It may be down.</Notice>
            </div>
          ) : null}
          <Props>
            <Prop icon={HeartPulse} label="Last check-in">{status.workerAt ? timeAgo(status.workerAt) : "Never"}</Prop>
            <Prop icon={Cpu} label="Scan lanes">{status.lanes}</Prop>
            <Prop icon={Hourglass} label="Waiting scans">
              {status.queued}
              {status.oldestQueued ? `, oldest ${timeAgo(status.oldestQueued)}` : ""}
            </Prop>
            <Prop icon={HardDrive} label="Disk">
              {status.disk ? (
                <span className={share > DISK_WARN ? "text-critical" : undefined}>
                  {gb(status.disk.used)} of {gb(status.disk.total)} ({Math.round(share * PERCENT)}%)
                </span>
              ) : null}
            </Prop>
            <Prop icon={Database} label="OpenVAS feed">
              {status.openvasFeed ? (
                <span className={feedOld ? "text-critical" : undefined}>
                  {status.openvasFeed.toISOString().slice(0, "YYYY-MM-DD".length)} ({timeAgo(status.openvasFeed)})
                </span>
              ) : (
                <span className="text-fg-5">Not reachable</span>
              )}
            </Prop>
          </Props>
        </Section>
        <Section icon={FileScan} title="File scanner">
          <Props>
            <Prop icon={Bug} label="ClamAV">{status.clamav ?? <span className="text-critical">Not answering</span>}</Prop>
            <Prop icon={FileScan} label="YARA rules">{status.yaraRules}</Prop>
          </Props>
        </Section>
        <Section icon={status.scansPaused ? Play : Pause} title={status.scansPaused ? "All scans are paused" : "Pause all scans"}>
          <form action={setScansPaused} className="space-y-3">
            <input type="hidden" name="paused" value={status.scansPaused ? "false" : "true"} />
            <p className="text-sm text-fg-3">
              {status.scansPaused
                ? "The worker and agents take no new scans. Waiting scans run once you resume."
                : "For an incident: the worker and agents stop taking new scans for every customer. Running scans finish."}
            </p>
            <button type="submit" className={buttonClass(status.scansPaused ? "primary" : "danger")}>
              {status.scansPaused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
              {status.scansPaused ? "Resume scans" : "Pause all scans"}
            </button>
          </form>
        </Section>
      </div>
    </>
  );
}
