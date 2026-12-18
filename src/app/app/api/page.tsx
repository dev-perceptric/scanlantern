import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BookOpen, FileScan, KeyRound, RefreshCw, Trash2 } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { ApiKeyForm } from "@/components/app/ApiKeyForm";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Notice, SectionTitle, buttonClass, panelClass, rowsClass, timeAgo } from "@/components/ui";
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

function EndpointList({ endpoints }: { readonly endpoints: readonly Endpoint[] }): ReactNode {
  return (
    <ul className={rowsClass}>
      {endpoints.map((endpoint) => (
        <li key={`${endpoint.method} ${endpoint.path}`} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
          <span className={`${METHOD_CHIP[endpoint.method]} w-14 justify-center`}>{endpoint.method}</span>
          <code className="font-mono text-fg-1 sm:w-56 sm:shrink-0">{endpoint.path}</code>
          <span className="text-fg-3">{endpoint.what}</span>
        </li>
      ))}
    </ul>
  );
}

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
    <section id="files" className="mb-12">
      <SectionTitle icon={FileScan}>File scanning</SectionTitle>
      <div className={`space-y-5 p-5 text-sm text-fg-2 ${panelClass}`}>
        <p>
          Check files your users upload, or files you download, for viruses and risky content. Each file goes through ClamAV, YARA malware rules, checks for hidden programs, Office macros and PDF scripts, and an adult image model. We throw the file away after the scan and keep only the result for 90 days.
        </p>
        <EndpointList endpoints={FILE_ENDPOINTS} />
        <pre className={codeBlock}>{example}</pre>
        <pre className={codeBlock}>{reply}</pre>
        <p>
          A <code className="font-mono">verdict</code> of <code className="font-mono">malicious</code> means a virus, a known bad file or a strong malware rule matched. <code className="font-mono">risky</code> means something needs a careful look, like a macro that runs on open, a PDF with scripts or an adult image. Findings with level <code className="font-mono">info</code> don&apos;t change the verdict.
        </p>
        <p>
          Callbacks are a POST with <code className="font-mono">{"{ \"type\": \"file.scanned\", \"data\": { … } }"}</code>. Check the <code className="font-mono">X-ScanLantern-Signature</code> header: it reads <code className="font-mono">t=TIMESTAMP,v1=HMAC</code>, where HMAC is the hex HMAC-SHA256 of <code className="font-mono">TIMESTAMP.BODY</code> made with your signing secret. Failed callbacks retry for about an hour.
        </p>
        {secret ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <details className="min-w-0 flex-1">
              <summary className="cursor-pointer font-semibold text-fg-1">Show the signing secret</summary>
              <code className="mt-2 block break-all font-mono text-fg-1">{secret}</code>
            </details>
            {manage ? (
              <form action={rotateCallbackSecretAction}>
                <button type="submit" className={buttonClass("ghost")}><RefreshCw aria-hidden="true" />Make a new secret</button>
              </form>
            ) : null}
          </div>
        ) : (
          <p className="text-fg-4">Only owners and admins can see the signing secret.</p>
        )}
      </div>
    </section>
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
    <section id="docs" className="mb-12">
      <SectionTitle icon={BookOpen}>How to use it</SectionTitle>
      <div className={`space-y-5 p-5 text-sm text-fg-2 ${panelClass}`}>
        <p>
          Base URL: <code className="font-mono text-fg-1">{base}</code>. Send the key in a header: <code className="font-mono text-fg-1">Authorization: Bearer sl_…</code>. Replies are JSON. Lists come in{" "}
          <code className="font-mono">data</code>, and errors in <code className="font-mono">error</code> with a code and a plain message.
        </p>
        <p>
          Each key can make {REQUESTS_PER_MINUTE} requests a minute. Lists return {DEFAULT_PAGE} items by default and up to {MAX_PAGE} with ?limit=. For changes pushed to you as they happen, add a
          webhook on the <Link href="/app/alerts" className="sl-link">Alerts</Link> page.
        </p>
        <EndpointList endpoints={ENDPOINTS} />
        <p>
          Scan names for <code className="font-mono">checks</code>: {DEFAULT_STEPS.map((step) => <code key={step} className="mr-1.5 font-mono text-fg-1">{step}</code>)}
        </p>
        <pre className={codeBlock}>{example}</pre>
        <pre className={codeBlock}>{reply}</pre>
      </div>
    </section>
  );
}

export default async function ApiPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const raw = await searchParams;
  const plan = planFor(workspace.plan);
  const manage = canManage(workspace);
  const keys = await listKeys(workspace.id);
  const secret = manage && plan.api ? await callbackSecret(workspace.id) : null;
  return (
    <>
      <PageTitle title="API" icon={PAGE_ICON.api}>
        Connect ScanLantern to your own tools: add targets, start scans, scan files and pull problems into a ticket system, a SIEM or a client portal.
        {workspace.parentId ? " Keys made here only reach this client workspace." : ""}
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />
      {plan.api ? null : (
        <div className="mb-8">
          <Notice kind="lamp">The API comes with paid plans. <Link href="/app/billing" className="sl-link">See plans</Link></Notice>
        </div>
      )}
      <section id="keys" className="mb-12">
        <SectionTitle icon={KeyRound}>Keys</SectionTitle>
        {keys.length ? (
          <ul className={rowsClass}>
            {keys.map((key) => (
              <li key={key.id} className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-fg-1">{key.name}</span>
                  <span className="block text-sm text-fg-4">
                    <code className="font-mono">{key.prefix}…</code> Made {timeAgo(key.createdAt)}{key.createdBy ? ` by ${key.createdBy}` : ""}. {key.lastUsedAt ? `Last used ${timeAgo(key.lastUsedAt)}.` : "Not used yet."}
                  </span>
                </span>
                <span className={key.access === "write" ? "sl-chip sl-chip--lamp" : "sl-chip"}>{API_ACCESS_LABEL[key.access]}</span>
                {manage ? (
                  <form action={revokeApiKey}>
                    <input type="hidden" name="keyId" value={key.id} />
                    <button type="submit" className={buttonClass("ghost")}><Trash2 aria-hidden="true" />Revoke</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className={`p-5 text-fg-3 ${panelClass}`}>No API keys yet.</p>
        )}
        {manage && plan.api ? (
          <div className="mt-6">
            <h3 className="mb-3 font-bold text-fg-1">Make a key</h3>
            <ApiKeyForm />
          </div>
        ) : null}
        {manage ? null : <p className="mt-4 text-sm text-fg-4">Only owners and admins can make or revoke keys.</p>}
      </section>
      <Docs base={appUrl("/api/v1")} />
      <FileDocs base={appUrl("/api/v1")} secret={secret} manage={manage} />
    </>
  );
}
