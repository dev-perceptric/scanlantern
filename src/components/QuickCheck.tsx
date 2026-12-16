"use client";

import Link from "next/link";
import { ArrowRight, CalendarClock, LoaderCircle, ScanSearch } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import type { QuickCheckResult } from "@/app/api/quick-check/route";
import { GradeBadge, Notice, SeverityBadge, buttonClass, panelClass } from "./ui";
import { isSeverity } from "@/lib/findings";
import { GRADE_TEXT } from "@/lib/grade";

const SHOWN = 3;

type State =
  | { readonly kind: "idle" }
  | { readonly kind: "running" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "done"; readonly result: QuickCheckResult };

export function QuickCheck(): ReactNode {
  const [domain, setDomain] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });

  async function run(event: FormEvent): Promise<void> {
    event.preventDefault();
    setState({ kind: "running" });
    try {
      const res = await fetch("/api/quick-check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ domain }) });
      const body: unknown = await res.json();
      if (!res.ok) {
        const message = typeof body === "object" && body && "error" in body ? String(body.error) : "Something went wrong.";
        setState({ kind: "error", message });
        return;
      }
      setState({ kind: "done", result: body as QuickCheckResult }); // shape set by our own API route
    } catch {
      setState({ kind: "error", message: "We couldn't reach ScanLantern. Check your connection and try again." });
    }
  }

  return (
    <div>
      <form onSubmit={run} className="sl-scanbar">
        <label htmlFor="qc-domain" className="sr-only">
          Your domain
        </label>
        <input
          id="qc-domain"
          value={domain}
          onChange={(event) => setDomain(event.target.value)}
          placeholder="yourcompany.com"
          autoComplete="off"
          spellCheck={false}
          required
        />
        <button type="submit" disabled={state.kind === "running"} className={buttonClass("primary")}>
          {state.kind === "running" ? <LoaderCircle aria-hidden="true" className="sl-spin" /> : <ScanSearch aria-hidden="true" />}
          {state.kind === "running" ? "Checking…" : "Run free check"}
        </button>
      </form>
      <p className="sl-help mt-3">Checks SSL, email spoofing protection, and website security settings. Takes about 10 seconds.</p>
      <div aria-live="polite">
        {state.kind === "error" ? (
          <div className="mt-4">
            <Notice kind="error">{state.message}</Notice>
          </div>
        ) : null}
        {state.kind === "done" ? <Result result={state.result} /> : null}
      </div>
    </div>
  );
}

function Result({ result }: { readonly result: QuickCheckResult }): ReactNode {
  const hidden = result.findings.length - SHOWN;
  return (
    <div className={`sl-glow mt-6 overflow-hidden p-6 [--glow-x:0%] [--glow-y:0%] ${panelClass}`}>
      <div className="flex items-center gap-5">
        <GradeBadge grade={result.grade} size="lg" />
        <div>
          <p className="sl-code text-fg-1">{result.host}</p>
          <p className="title-3 mt-2 text-fg-1">{GRADE_TEXT[result.grade]}</p>
          {result.tls.ok && result.tls.daysLeft !== undefined ? (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-fg-4">
              <CalendarClock size={14} aria-hidden="true" />
              SSL certificate expires in {result.tls.daysLeft} days.</p>
          ) : null}
        </div>
      </div>
      {result.findings.length ? (
        <ul className="mt-6 divide-y divide-bg-6 border-t border-bg-6">
          {result.findings.slice(0, SHOWN).map((finding) => (
            <li key={finding.title} className="py-4">
              <div className="flex items-start gap-3">
                {isSeverity(finding.severity) ? <SeverityBadge severity={finding.severity} /> : null}
                <p className="font-semibold text-fg-1">{finding.title}</p>
              </div>
              <p className="mt-1 text-sm text-fg-3">{finding.summary}</p>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 flex flex-col gap-4 rounded-md bg-bg-6 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-fg-3">
          {hidden > 0 ? `${hidden} more problems found. ` : ""}
          This quick check only looks at the surface. A full scan also checks open ports, known flaws, and exposed files.
        </p>
        <Link href={`/signup?domain=${encodeURIComponent(result.host)}`} className={buttonClass("primary")}>
          Get full scan free
          <ArrowRight aria-hidden="true" className="sl-arrow" />
        </Link>
      </div>
    </div>
  );
}
