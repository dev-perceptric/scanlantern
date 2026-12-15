"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import type { QuickCheckResult } from "@/app/api/quick-check/route";
import { GradeBadge, SeverityBadge, buttonClass } from "./ui";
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
      <form onSubmit={run} className="flex flex-col gap-2 sm:flex-row">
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
          className="min-w-0 flex-1 rounded-md border border-white/20 bg-white/10 px-4 py-3 text-base text-white placeholder:text-white/50 focus:border-lamp focus:outline-none"
        />
        <button type="submit" disabled={state.kind === "running"} className={`${buttonClass("lamp")} px-6 py-3 text-base`}>
          {state.kind === "running" ? "Checking…" : "Run free check"}
        </button>
      </form>
      <p className="mt-2 text-sm text-white/60">Checks SSL, email spoofing protection, and website security settings. Takes about 10 seconds.</p>
      <div aria-live="polite">
        {state.kind === "error" ? <p className="mt-4 rounded-md bg-red-500/15 px-4 py-3 text-sm text-red-100">{state.message}</p> : null}
        {state.kind === "done" ? <Result result={state.result} /> : null}
      </div>
    </div>
  );
}

function Result({ result }: { readonly result: QuickCheckResult }): ReactNode {
  const hidden = result.findings.length - SHOWN;
  return (
    <div className="mt-6 rounded-lg bg-white p-5 text-ink shadow-xl">
      <div className="flex items-center gap-4">
        <GradeBadge grade={result.grade} size="lg" />
        <div>
          <p className="text-lg font-bold">{result.host}</p>
          <p className="text-sm text-slate">{GRADE_TEXT[result.grade]}</p>
          {result.tls.ok && result.tls.daysLeft !== undefined ? (
            <p className="text-sm text-slate">SSL certificate expires in {result.tls.daysLeft} days.</p>
          ) : null}
        </div>
      </div>
      {result.findings.length ? (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {result.findings.slice(0, SHOWN).map((finding) => (
            <li key={finding.title} className="py-3">
              <div className="flex items-start gap-2">
                {isSeverity(finding.severity) ? <SeverityBadge severity={finding.severity} /> : null}
                <p className="font-semibold">{finding.title}</p>
              </div>
              <p className="mt-1 text-sm text-slate">{finding.summary}</p>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 flex flex-col gap-3 rounded-md bg-paper p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          {hidden > 0 ? `${hidden} more problems found. ` : ""}
          This quick check only looks at the surface. A full scan also checks open ports, known flaws, and exposed files.
        </p>
        <Link href={`/signup?domain=${encodeURIComponent(result.host)}`} className={buttonClass("primary")}>
          Get full scan free
        </Link>
      </div>
    </div>
  );
}
