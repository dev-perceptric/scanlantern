import Link from "next/link";
import type { ReactNode } from "react";
import { SEVERITY_LABEL, STATUS_LABEL, type FindingStatus, type Severity } from "@/lib/findings";
import { GRADE_STYLE, type Grade } from "@/lib/grade";

export function Logo({ dark = false }: { readonly dark?: boolean }): ReactNode {
  return (
    <span className={`inline-flex items-center gap-2 text-lg font-bold tracking-tight ${dark ? "text-white" : "text-ink"}`}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 3h6M12 3v2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M7 8a5 5 0 0 1 10 0v8a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3z" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="13" r="2.6" fill="#ffc857" />
      </svg>
      ScanLantern
    </span>
  );
}

const SEVERITY_STYLE: Readonly<Record<Severity, string>> = {
  critical: "bg-sev-critical text-white",
  high: "bg-sev-high text-white",
  medium: "bg-sev-medium text-white",
  low: "bg-sev-low text-white",
  info: "bg-sev-info/20 text-slate",
};

export function SeverityBadge({ severity }: { readonly severity: Severity }): ReactNode {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${SEVERITY_STYLE[severity]}`}>{SEVERITY_LABEL[severity]}</span>;
}

const STATUS_STYLE: Readonly<Record<FindingStatus, string>> = {
  open: "text-ink border-ink/30",
  accepted: "text-slate border-line",
  false_positive: "text-slate border-line",
  fixed: "text-emerald-700 border-emerald-300",
};

export function StatusBadge({ status }: { readonly status: FindingStatus }): ReactNode {
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

const GRADE_SIZE = { sm: "h-8 w-8 text-base", lg: "h-20 w-20 text-5xl" } as const;

export function GradeBadge({ grade, size = "sm" }: { readonly grade: Grade; readonly size?: keyof typeof GRADE_SIZE }): ReactNode {
  return (
    <span className={`inline-flex items-center justify-center rounded-lg font-bold ${GRADE_SIZE[size]} ${GRADE_STYLE[grade]}`} aria-label={`Grade ${grade}`}>
      {grade}
    </span>
  );
}

const BUTTON_STYLE = {
  primary: "bg-night text-white hover:bg-night-deep",
  lamp: "bg-lamp text-night hover:bg-lamp-soft",
  ghost: "border border-line bg-white text-ink hover:border-ink/40",
  danger: "border border-red-200 bg-white text-red-700 hover:border-red-400",
} as const;

export type ButtonKind = keyof typeof BUTTON_STYLE;

export const buttonClass = (kind: ButtonKind = "primary"): string =>
  `inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${BUTTON_STYLE[kind]}`;

export function ButtonLink({ href, kind = "primary", children }: { readonly href: string; readonly kind?: ButtonKind; readonly children: ReactNode }): ReactNode {
  return (
    <Link href={href} className={buttonClass(kind)}>
      {children}
    </Link>
  );
}

export const inputClass =
  "w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-slate/60 focus:border-night focus:outline-none";

export function Field({ label, hint, children }: { readonly label: string; readonly hint?: string; readonly children: ReactNode }): ReactNode {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-slate">{hint}</span> : null}
    </label>
  );
}

export function Notice({ kind = "info", children }: { readonly kind?: "info" | "error" | "ok"; readonly children: ReactNode }): ReactNode {
  const style = { info: "border-line bg-white", error: "border-red-200 bg-red-50 text-red-900", ok: "border-emerald-200 bg-emerald-50 text-emerald-900" }[kind];
  return <div className={`rounded-md border px-4 py-3 text-sm ${style}`}>{children}</div>;
}

export function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }): ReactNode {
  return (
    <div className="rounded-lg border border-dashed border-line bg-white px-6 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-2 text-sm text-slate">{children}</div> : null}
    </div>
  );
}

const RTF = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ["day", DAY_MS],
  ["hour", HOUR_MS],
  ["minute", MINUTE_MS],
];

export function timeAgo(date: Date | string | null | undefined): string {
  if (!date) return "never";
  const diff = new Date(date).getTime() - Date.now();
  const unit = UNITS.find(([, ms]) => Math.abs(diff) >= ms);
  return unit ? RTF.format(Math.round(diff / unit[1]), unit[0]) : "just now";
}
