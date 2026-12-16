import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { NessusUpload } from "@/components/app/NessusUpload";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { CircleAlert, CircleCheck, CloudDownload, FileUp, Link2, Link2Off, Lock, PlugZap, RefreshCw, Save, Sparkles } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { ButtonLink, Field, SectionTitle, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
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
        Make keys for a user that can only view scans. We store them encrypted and only read scan results. Nessus must be reachable from the internet; if it isn&apos;t,
        upload files instead.
      </p>
      <button type="submit" className={buttonClass("primary")}>
        {link ? <Save aria-hidden="true" /> : <PlugZap aria-hidden="true" />}
        {link ? "Save new keys" : "Connect"}
      </button>
    </form>
  );
}

function ScanPicks({ link, editable }: { readonly link: NessusLinkRow; readonly editable: boolean }): ReactNode {
  if (!link.scans.length) {
    return <p className="text-fg-3">{link.syncPending || !link.syncedAt ? "Listing your scans…" : "This account has no scans the keys can see."}</p>;
  }
  return (
    <form action={pickNessusScans} className="space-y-5">
      <ul className="divide-y divide-bg-6 rounded-md bg-bg-6">
        {link.scans.map((scan) => (
          <li key={scan.scanId}>
            <label className="flex items-center gap-3 px-4 py-3 text-sm">
              <input type="checkbox" name="scan" value={scan.scanId} defaultChecked={scan.picked} disabled={!editable} className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-fg-1">{scan.name}</span>
              <span className="shrink-0 text-fg-4">{scanState(scan)}</span>
            </label>
          </li>
        ))}
      </ul>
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
  if (link.syncPending) return "Sync waiting to start";
  return link.syncedAt ? `Last synced ${timeAgo(link.syncedAt)}` : "Not synced yet";
}

function Account({ link, editable }: { readonly link: NessusLinkRow; readonly editable: boolean }): ReactNode {
  const status = syncStatus(link);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="flex items-center gap-2 font-mono text-fg-1">
          <Link2 size={15} aria-hidden="true" className="text-fg-4" />
          {link.baseUrl}
        </span>
        {link.error ? (
          <span className="sl-chip sl-chip--high">
            <CircleAlert aria-hidden="true" />
            Sync failed
          </span>
        ) : (
          <span className="sl-chip sl-chip--ok">
            <CircleCheck aria-hidden="true" />
            Connected
          </span>
        )}
        <span className="text-fg-4">{status}. Picked scans sync every 6 hours.</span>
      </div>
      {link.error ? <p className="rounded-md bg-bg-6 p-4 text-sm text-fg-2">{link.error}</p> : null}
      <ScanPicks link={link} editable={editable} />
      {editable ? (
        <div className="flex flex-wrap items-center gap-6 text-sm">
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
      <PageTitle title="Bring your own Nessus" icon={PAGE_ICON.nessus}>
        Already run Nessus or Tenable? Bring the results here. Each host goes to the target it belongs to, and its problems join your other findings, reports and
        alerts. Problems Nessus stops seeing are marked fixed.
      </PageTitle>
      <Flash error={param(query.error)} ok={OK_TEXT[param(query.ok) ?? ""]} />
      {allowed ? null : (
        <section className={`mb-10 p-6 sm:p-8 ${panelClass}`}>
          <SectionTitle icon={Lock}>Paid plans only</SectionTitle>
          <p className="text-fg-3">Nessus imports come with every paid plan.</p>
          <div className="mt-4">
            <ButtonLink href="/#pricing" kind="shade" icon={Sparkles}>
              See plans
            </ButtonLink>
          </div>
        </section>
      )}

      <section className="mb-10 grid gap-10 lg:grid-cols-2">
        <div className={`p-6 sm:p-8 ${panelClass}`}>
          <SectionTitle icon={FileUp}>Upload a .nessus file</SectionTitle>
          <p className="mb-5 text-sm text-fg-3">
            Works with every Nessus, including Professional and Essentials. Open a finished scan, pick Export, then Nessus. Up to 24 MB. Hosts match a target by
            name, by an address a domain points to, or by a private network an agent scans.
          </p>
          <NessusUpload disabled={!allowed || !editable} />
        </div>
        <div className={`p-6 sm:p-8 ${panelClass}`}>
          <SectionTitle icon={PlugZap}>{link ? "Connected account" : "Connect an account"}</SectionTitle>
          <p className="mb-5 text-sm text-fg-3">For Tenable Vulnerability Management or Nessus Manager. We pull the scans you pick and keep them up to date.</p>
          {link ? <Account link={link} editable={editable} /> : null}
          {editable && allowed && !link ? <ConnectForm /> : null}
          {editable && allowed && link ? (
            <details className="mt-8">
              <summary className="sl-link cursor-pointer text-sm">Change the address or keys</summary>
              <div className="mt-5">
                <ConnectForm link={link} />
              </div>
            </details>
          ) : null}
        </div>
      </section>
    </>
  );
}
