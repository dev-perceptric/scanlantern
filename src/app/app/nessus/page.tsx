import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { NessusUpload } from "@/components/app/NessusUpload";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Activity, CircleAlert, CircleCheck, CloudDownload, FileUp, Info, KeyRound, Link2, Link2Off, ListChecks, Lock, PlugZap, Radar, RefreshCw, Save, Sparkles, SquareCheck, Timer } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { ButtonLink, Field, Notice, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { planFor } from "@/lib/plans";
import { getNessusLink, type NessusLinkRow, type NessusScanRow } from "@/lib/queries";
import { connectNessus, disconnectNessus, pickNessusScans, syncNessusNow } from "../actions";

export const metadata: Metadata = { title: "Nessus" };

const OK_TEXT: Readonly<Record<string, string>> = {
  connected: "Connected. We're checking the keys and listing your scans now.",
  picked: "Saved. We're importing the scans you picked now.",
  sync: "Syncing now.",
  disconnected: "Disconnected. We deleted the keys. Findings you already imported stay.",
};

const FINISHED: ReadonlySet<string> = new Set(["completed", "imported"]);

function scanState(scan: NessusScanRow): string {
  if (!FINISHED.has(scan.status)) return scan.status ? `Nessus says ${scan.status}` : "No results yet";
  if (!scan.picked) return scan.modifiedAt ? `Finished ${timeAgo(scan.modifiedAt)}` : "Finished";
  const current = scan.importedModifiedAt && scan.modifiedAt && scan.importedModifiedAt >= scan.modifiedAt;
  return current ? `Imported, finished ${timeAgo(scan.modifiedAt)}` : "Waiting to import";
}

function ConnectForm({ link }: { readonly link?: NessusLinkRow }): ReactNode {
  return (
    <form action={connectNessus} className="space-y-5">
      <Field label="Address" hint="Tenable Vulnerability Management is https://cloud.tenable.com. For Nessus Manager, use the address you open it at, with its port.">
        <input name="url" type="url" required defaultValue={link?.baseUrl ?? "https://cloud.tenable.com"} autoComplete="off" spellCheck={false} className={`${inputClass} font-mono [font-variation-settings:normal]`} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Access key">
          <input name="accessKey" required autoComplete="off" spellCheck={false} className={`${inputClass} font-mono [font-variation-settings:normal]`} />
        </Field>
        <Field label="Secret key">
          <input name="secretKey" type="password" required autoComplete="off" spellCheck={false} className={`${inputClass} font-mono [font-variation-settings:normal]`} />
        </Field>
      </div>
      <label className="flex gap-3 text-sm text-fg-3">
        <input type="checkbox" name="selfSigned" value="yes" defaultChecked={link?.allowSelfSigned} className="mt-1 size-4 shrink-0" />
        <span>Nessus uses its own certificate (the self-signed one it makes when installed)</span>
      </label>
      <p className="text-sm text-fg-4">
        Use keys for a user that can only view scans. We store them encrypted. Nessus must be reachable from the internet; if not, upload files instead.
      </p>
      <button type="submit" className={buttonClass("primary")}>
        {link ? <Save aria-hidden="true" /> : <PlugZap aria-hidden="true" />}
        {link ? "Save new keys" : "Connect"}
      </button>
    </form>
  );
}

const SCAN_COLUMNS: readonly Column[] = [
  { label: "Import", icon: SquareCheck, align: "center", width: "72px" },
  { label: "Scan", icon: Radar },
  { label: "State", icon: Activity, width: "240px" },
];

function ScanPicks({ link, editable }: { readonly link: NessusLinkRow; readonly editable: boolean }): ReactNode {
  if (!link.scans.length) {
    return <p className={`p-5 text-fg-3 ${panelClass}`}>{link.syncPending || !link.syncedAt ? "Listing your scans…" : "This account has no scans the keys can see."}</p>;
  }
  return (
    <form action={pickNessusScans} className="space-y-5">
      <Sheet columns={SCAN_COLUMNS} label="Nessus scans" minWidth="560px">
        {link.scans.map((scan) => (
          <tr key={scan.scanId}>
            <Cell align="center">
              <input type="checkbox" name="scan" value={scan.scanId} defaultChecked={scan.picked} disabled={!editable} aria-label={`Import ${scan.name}`} className="size-4 align-middle" />
            </Cell>
            <TitleCell icon={Radar}>{scan.name}</TitleCell>
            <Cell muted>{scanState(scan)}</Cell>
          </tr>
        ))}
      </Sheet>
      {editable ? (
        <button type="submit" className={buttonClass("primary")}>
          <CloudDownload aria-hidden="true" />
          Import picked scans
        </button>
      ) : null}
    </form>
  );
}

function syncStatus(link: NessusLinkRow): string {
  if (link.syncPending) return "Waiting to start";
  return link.syncedAt ? timeAgo(link.syncedAt) : "Not yet";
}

function LinkState({ link }: { readonly link?: NessusLinkRow }): ReactNode {
  if (!link) return <span className="sl-chip">Not connected</span>;
  if (link.error) {
    return (
      <span className="sl-chip sl-chip--high">
        <CircleAlert aria-hidden="true" />
        Sync failed
      </span>
    );
  }
  return (
    <span className="sl-chip sl-chip--ok">
      <CircleCheck aria-hidden="true" />
      Connected
    </span>
  );
}

function Facts({ link, editable }: { readonly link?: NessusLinkRow; readonly editable: boolean }): ReactNode {
  return (
    <div className="space-y-5">
      <Props>
        <Prop icon={PlugZap} label="Account">
          <LinkState link={link} />
        </Prop>
        <Prop icon={Link2} label="Address">{link ? <span className="break-all font-mono text-[12.5px]">{link.baseUrl}</span> : null}</Prop>
        <Prop icon={RefreshCw} label="Last sync">{link ? syncStatus(link) : null}</Prop>
        <Prop icon={ListChecks} label="Picked scans">{link ? `${link.scans.filter((scan) => scan.picked).length} of ${link.scans.length}` : null}</Prop>
        <Prop icon={Timer} label="Syncs every">6 hours</Prop>
        <Prop icon={FileUp} label="Files">.nessus, up to 24 MB</Prop>
      </Props>
      {link && editable ? (
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <form action={syncNessusNow}>
            <button type="submit" className={buttonClass("shade")}>
              <RefreshCw aria-hidden="true" />
              Sync now
            </button>
          </form>
          <form action={disconnectNessus}>
            <button type="submit" className="sl-link inline-flex items-center gap-1.5 text-critical">
              <Link2Off size={14} aria-hidden="true" />
              Disconnect and delete the keys
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

export default async function NessusPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  const { workspace } = await requireWorkspace();
  const allowed = planFor(workspace.plan).nessus;
  const editable = canEdit(workspace);
  const link = await getNessusLink(workspace.id);
  const waiting = Boolean(link && (link.syncPending || !link.syncedAt));
  return (
    <>
      {waiting ? <AutoRefresh /> : null}
      <PageTitle title="Bring your own Nessus" icon={PAGE_ICON.nessus} action={allowed ? undefined : <ButtonLink href="/#pricing" kind="shade" icon={Sparkles}>See plans</ButtonLink>}>
        Bring Nessus or Tenable results here. They join your findings, reports and alerts.
      </PageTitle>
      <Flash error={param(query.error)} ok={OK_TEXT[param(query.ok) ?? ""]} />
      {allowed ? null : (
        <div className="mb-8">
          <Notice kind="lamp">
            <span className="inline-flex items-center gap-1.5"><Lock size={14} aria-hidden="true" />Nessus imports come with every paid plan.</span>
          </Notice>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <Section icon={FileUp} title="Upload a .nessus file" meta="Any Nessus, up to 24 MB">
            <div className={`p-5 ${panelClass}`}>
              <p className="mb-5 text-sm text-fg-3">
                Open a finished scan, pick Export, then Nessus. Hosts match a target by name, by an address a domain points to, or by a network an agent scans.
              </p>
              <NessusUpload disabled={!allowed || !editable} />
            </div>
          </Section>
          <div className="mt-8">
            <Section icon={PlugZap} title={link ? "Scans in the connected account" : "Connect an account"} meta="Tenable VM or Nessus Manager">
              {link ? <ScanPicks link={link} editable={editable} /> : null}
              {editable && allowed && !link ? (
                <div className={`p-5 ${panelClass}`}>
                  <ConnectForm />
                </div>
              ) : null}
              {!link && !(editable && allowed) ? <p className={`p-5 text-fg-3 ${panelClass}`}>No account connected.</p> : null}
              {editable && allowed && link ? (
                <details className={`mt-5 p-5 ${panelClass}`}>
                  <summary className="sl-link inline-flex cursor-pointer items-center gap-1.5 text-sm">
                    <KeyRound size={14} aria-hidden="true" />
                    Change the address or keys
                  </summary>
                  <div className="mt-5">
                    <ConnectForm link={link} />
                  </div>
                </details>
              ) : null}
            </Section>
          </div>
        </div>
        <Section icon={Info} title="Connection">
          {link?.error ? <p className="mb-4 rounded-md bg-bg-6 p-4 text-sm text-fg-2">{link.error}</p> : null}
          <Facts link={link} editable={editable} />
        </Section>
      </div>
    </>
  );
}
