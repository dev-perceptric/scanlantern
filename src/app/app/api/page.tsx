import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Archive, ArrowLeftRight, BookOpen, Braces, CalendarPlus, Clock, FileScan, FileSignature, Gauge, Hash, Info, KeyRound, KeySquare, Link2, ListChecks, MoreHorizontal, Plus, RefreshCw, Route, Rows3, ScanSearch, ShieldAlert, ShieldCheck, Trash2, Webhook } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { ApiKeyForm } from "@/components/app/ApiKeyForm";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ButtonLink, Notice, buttonClass, timeAgo } from "@/components/ui";
import { canManage, requireWorkspace } from "@/lib/auth";
import { appUrl } from "@/lib/email";
import { planFor } from "@/lib/plans";
import { DEFAULT_STEPS } from "@/lib/scans";
import { API_ACCESS_LABEL, DEFAULT_PAGE, MAX_PAGE, REQUESTS_PER_MINUTE, listKeys } from "@/lib/public-api";
import { callbackSecret } from "@/lib/file-scans";
import { revokeApiKey, rotateCallbackSecretAction } from "../api-actions";

export const metadata: Metadata = { title: "API" };

const OK_TEXT: Readonly<Record<string, string>> = {
  revoked: "Key revoked. Requests with it now get a 401.",
  secret: "New signing secret made. Update the code that checks callbacks.",
};

interface Endpoint {
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly what: string;
}

const ENDPOINTS: readonly Endpoint[] = [
  { method: "GET", path: "/workspace", what: "The workspace this key belongs to. Good for testing a key." },
  { method: "GET", path: "/targets", what: "Every target, with its grade and open problems per severity." },
  { method: "POST", path: "/targets", what: "Add a target. Body: { \"host\": \"example.com\", \"consent\": true }. The reply holds the DNS record or file that proves you own it." },
  { method: "GET", path: "/targets/{id}", what: "One target." },
  { method: "POST", path: "/targets/{id}/verify", what: "Look for the ownership proof now. When found, the first scan starts." },
  { method: "GET", path: "/targets/{id}/scans", what: "A target's scans, newest first." },
  { method: "POST", path: "/targets/{id}/scans", what: "Start a scan. Body: {} for every scan, or { \"checks\": [\"ports\", \"ssl\"] }. Attack scans start only in the app. Gives 409 if a scan is already queued or running." },
  { method: "GET", path: "/scans", what: "Recent scans. Filter with ?target_id=." },
  { method: "GET", path: "/scans/{id}", what: "One scan and each step's state. Poll until status is done or failed." },
  { method: "GET", path: "/findings", what: "Problems, worst first. Filters: status, severity, target_id, tag. Paging: limit and offset; next_offset is null on the last page." },
  { method: "GET", path: "/findings/{id}", what: "One problem with its fix steps, evidence, CVEs and scores." },
  { method: "POST", path: "/evidence", what: "Make a SOC 2 evidence pack. Body: { \"months\": 12 } or { \"start\": \"2026-01-01\", \"end\": \"2026-12-31\" }. Answers 202. Gives 409 if a pack is already being made." },
  { method: "GET", path: "/evidence/{id}", what: "One evidence pack. Poll until status is ready or failed, then get download_url with the same key." },
  { method: "GET", path: "/evidence/{id}/download", what: "The pack's ZIP. Gives 410 after it expires." },
];

const FILE_ENDPOINTS: readonly Endpoint[] = [
  { method: "POST", path: "/files", what: "Scan a file and wait for the result. Send multipart/form-data with the file in \"file\". Optional fields: \"callback\" (an https URL) and \"metadata\" (a JSON object of up to 10 strings you get back)." },
  { method: "POST", path: "/files/async", what: "Same as POST /files, but answers 202 at once and scans in the background. Poll GET /files/{id} or use a callback." },
  { method: "POST", path: "/files/fetch", what: "Download a file from a public URL and scan it in the background. Body: { \"url\": \"https://…\", \"callback\": \"https://…\" }. Answers 202." },
  { method: "GET", path: "/files/{id}", what: "One file scan: status, verdict (clean, risky or malicious), findings and hashes." },
  { method: "GET", path: "/files", what: "Recent file scans. Filter with ?verdict=. Paging: limit and offset." },
];

const METHOD_CHIP: Readonly<Record<Endpoint["method"], string>> = { GET: "sl-chip sl-chip--ok", POST: "sl-chip sl-chip--lamp" };

const codeBlock = "overflow-x-auto rounded-lg bg-bg-6 p-4 font-mono text-xs leading-relaxed text-fg-2";

const ENDPOINT_COLUMNS: readonly Column[] = [
  { label: "Method", icon: ArrowLeftRight, width: "90px" },
  { label: "Path", icon: Route, width: "230px" },
  { label: "What it does", icon: Info },
];

function EndpointList({ endpoints, label }: { readonly endpoints: readonly Endpoint[]; readonly label: string }): ReactNode {
  return (
    <Sheet columns={ENDPOINT_COLUMNS} label={label} minWidth="720px">
      {endpoints.map((endpoint) => (
        <tr key={`${endpoint.method} ${endpoint.path}`}>
          <Cell>
            <span className={`${METHOD_CHIP[endpoint.method]} w-14 justify-center`}>{endpoint.method}</span>
          </Cell>
          <Cell mono>{endpoint.path}</Cell>
          <Cell>{endpoint.what}</Cell>
        </tr>
      ))}
    </Sheet>
  );
}

const code = "font-mono text-[12.5px] text-fg-1";

function FileDocs({ base, secret, manage }: { readonly base: string; readonly secret: string | null; readonly manage: boolean }): ReactNode {
  const example = `# Scan a file and wait for the answer
curl -H "Authorization: Bearer $SCANLANTERN_KEY" -F "file=@invoice.pdf" ${base}/files

# Scan in the background and get the result posted to you
curl -H "Authorization: Bearer $SCANLANTERN_KEY" -F "file=@upload.zip" \\
  -F "callback=https://example.com/hooks/scanlantern" -F 'metadata={"user":"42"}' ${base}/files/async`;
  const reply = `{ "data": { "id": "…", "status": "done", "verdict": "malicious",
    "findings": [ { "code": "virus.Eicar-Test-Signature", "engine": "clamav", "level": "malicious",
                    "name": "Eicar-Test-Signature", "detail": "Matched a ClamAV signature." } ],
    "file": { "name": "invoice.pdf", "size": 68, "mime": "text/plain", "sha256": "…", "sha1": "…", "md5": "…" },
    "metadata": {}, "callback": null, "created_at": "…", "finished_at": "…" } }`;
  return (
    <div className="mt-8">
      <Section id="files" icon={FileScan} title="File scanning">
        <div className="space-y-5 text-sm text-fg-2">
          <Props>
            <Prop icon={ScanSearch} label="Checks">
              ClamAV, YARA malware rules, hidden programs, Office macros, PDF scripts and an adult image model.
            </Prop>
            <Prop icon={Archive} label="Kept">
              We throw the file away after the scan and keep only the result for 90 days.
            </Prop>
            <Prop icon={ShieldAlert} label="Verdicts">
              <span>
                <code className={code}>malicious</code>: a virus, a known bad file or a strong malware rule matched. <code className={code}>risky</code>: needs a careful look, like a macro that runs on open, a PDF with scripts or an adult image. Findings with level <code className={code}>info</code> don&apos;t change the verdict.
              </span>
            </Prop>
            <Prop icon={Webhook} label="Callbacks">
              <span>
                A POST with <code className={code}>{"{ \"type\": \"file.scanned\", \"data\": { … } }"}</code>. Failed callbacks retry for about an hour.
              </span>
            </Prop>
            <Prop icon={FileSignature} label="Signature">
              <span>
                The <code className={code}>X-ScanLantern-Signature</code> header reads <code className={code}>t=TIMESTAMP,v1=HMAC</code>, where HMAC is the hex HMAC-SHA256 of <code className={code}>TIMESTAMP.BODY</code> made with your signing secret.
              </span>
            </Prop>
            <Prop icon={KeySquare} label="Signing secret">
              {secret ? (
                <span className="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer font-semibold text-fg-1">Show the signing secret</summary>
                    <code className="mt-2 block break-all font-mono text-fg-1">{secret}</code>
                  </details>
                  {manage ? (
                    <form action={rotateCallbackSecretAction}>
                      <button type="submit" className={buttonClass("ghost")}><RefreshCw aria-hidden="true" />Make a new secret</button>
                    </form>
                  ) : null}
                </span>
              ) : (
                <span className="text-fg-4">Only owners and admins can see the signing secret.</span>
              )}
            </Prop>
          </Props>
          <EndpointList endpoints={FILE_ENDPOINTS} label="File endpoints" />
          <div className="grid gap-4 xl:grid-cols-2">
            <pre className={codeBlock}>{example}</pre>
            <pre className={codeBlock}>{reply}</pre>
          </div>
        </div>
      </Section>
    </div>
  );
}

function Docs({ base }: { readonly base: string }): ReactNode {
  const example = `# Check the key
curl -H "Authorization: Bearer $SCANLANTERN_KEY" ${base}/workspace

# Start a scan and poll it
curl -X POST -H "Authorization: Bearer $SCANLANTERN_KEY" -H "Content-Type: application/json" \\
  -d '{}' ${base}/targets/TARGET_ID/scans
curl -H "Authorization: Bearer $SCANLANTERN_KEY" ${base}/scans/SCAN_ID

# Open critical problems
curl -H "Authorization: Bearer $SCANLANTERN_KEY" "${base}/findings?status=open&severity=critical"`;
  const reply = `{ "data": [ { "id": "…", "host": "example.com", "severity": "high", "title": "…", "fix": { … }, "url": "…" } ],
  "next_offset": 50 }

{ "error": { "code": "read_only", "message": "This key can only read. …" } }`;
  return (
    <div className="mt-8">
      <Section id="docs" icon={BookOpen} title="How to use it">
        <div className="space-y-5 text-sm text-fg-2">
          <Props>
            <Prop icon={Link2} label="Base URL">
              <code className={code}>{base}</code>
            </Prop>
            <Prop icon={KeyRound} label="Auth header">
              <code className={code}>Authorization: Bearer sl_…</code>
            </Prop>
            <Prop icon={Braces} label="Replies">
              <span>
                JSON. Lists come in <code className={code}>data</code>, errors in <code className={code}>error</code> with a code and a plain message.
              </span>
            </Prop>
            <Prop icon={Gauge} label="Rate limit">{REQUESTS_PER_MINUTE} requests a minute per key</Prop>
            <Prop icon={Rows3} label="Page size">
              {DEFAULT_PAGE} by default, up to {MAX_PAGE} with ?limit=
            </Prop>
            <Prop icon={ListChecks} label="Scan checks">
              <span className="flex flex-wrap gap-1.5">
                {DEFAULT_STEPS.map((step) => <code key={step} className="sl-chip font-mono">{step}</code>)}
              </span>
            </Prop>
            <Prop icon={Webhook} label="Push updates">
              <span>
                Add a webhook on the <Link href="/app/alerts" className="sl-link">Alerts</Link> page.
              </span>
            </Prop>
          </Props>
          <EndpointList endpoints={ENDPOINTS} label="Endpoints" />
          <div className="grid gap-4 xl:grid-cols-2">
            <pre className={codeBlock}>{example}</pre>
            <pre className={codeBlock}>{reply}</pre>
          </div>
        </div>
      </Section>
    </div>
  );
}

const KEY_COLUMNS: readonly Column[] = [
  { label: "Name", icon: KeyRound },
  { label: "Key", icon: Hash, width: "130px" },
  { label: "Access", icon: ShieldCheck, width: "130px" },
  { label: "Made", icon: CalendarPlus, width: "200px" },
  { label: "Last used", icon: Clock, width: "130px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "120px" },
];

export default async function ApiPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const raw = await searchParams;
  const plan = planFor(workspace.plan);
  const manage = canManage(workspace);
  const keys = await listKeys(workspace.id);
  const secret = manage && plan.api ? await callbackSecret(workspace.id) : null;
  return (
    <>
      <PageTitle title="API" icon={PAGE_ICON.api} action={manage && plan.api ? <ButtonLink href="#new-key" icon={Plus}>Make a key</ButtonLink> : undefined}>
        Add targets, start scans, scan files and pull findings into your own tools.
        {workspace.parentId ? " Keys made here only reach this client workspace." : ""}
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />
      {plan.api ? null : (
        <div className="mb-8">
          <Notice kind="lamp">The API comes with paid plans. <Link href="/app/billing" className="sl-link">See plans</Link></Notice>
        </div>
      )}
      <Section id="keys" icon={KeyRound} title="Keys" meta={manage ? `${keys.length} ${keys.length === 1 ? "key" : "keys"}` : "Only owners and admins can make or revoke keys"}>
        <Sheet columns={KEY_COLUMNS} label="API keys" minWidth="820px" empty={keys.length ? undefined : "No API keys yet."}>
          {keys.map((key) => (
            <tr key={key.id}>
              <TitleCell icon={KeyRound}>{key.name}</TitleCell>
              <Cell mono muted>{key.prefix}…</Cell>
              <Cell>
                <span className={key.access === "write" ? "sl-chip sl-chip--lamp" : "sl-chip"}>{API_ACCESS_LABEL[key.access]}</span>
              </Cell>
              <Cell muted>
                {timeAgo(key.createdAt)}
                {key.createdBy ? ` by ${key.createdBy}` : ""}
              </Cell>
              <Cell muted>{key.lastUsedAt ? timeAgo(key.lastUsedAt) : "Not used yet"}</Cell>
              <Cell align="right">
                {manage ? (
                  <form action={revokeApiKey} className="inline-flex">
                    <input type="hidden" name="keyId" value={key.id} />
                    <button type="submit" className={buttonClass("ghost")}><Trash2 aria-hidden="true" />Revoke</button>
                  </form>
                ) : null}
              </Cell>
            </tr>
          ))}
        </Sheet>
      </Section>
      {manage && plan.api ? (
        <div className="mt-8">
          <Section id="new-key" icon={Plus} title="Make a key">
            <ApiKeyForm />
          </Section>
        </div>
      ) : null}
      <Docs base={appUrl("/api/v1")} />
      <FileDocs base={appUrl("/api/v1")} secret={secret} manage={manage} />
    </>
  );
}
