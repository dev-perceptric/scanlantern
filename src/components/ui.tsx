import Link from "next/link";
import type { ReactNode } from "react";
import { SEVERITY_LABEL, STATUS_LABEL, type FindingStatus, type Severity } from "@/lib/findings";
import type { Grade } from "@/lib/grade";

/** Wordmark: DINish 800 after a small lamp square. There is no drawn logo yet. */
export function Logo(): ReactNode {
  return (
    <span className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-fg-1">
      <span className="size-3 rounded-[2px] bg-lamp" aria-hidden="true" />
      ScanLantern
    </span>
  );
}

export function SeverityBadge({ severity }: { readonly severity: Severity }): ReactNode {
  return <span className={`sl-sev sl-sev--${severity}`}>{SEVERITY_LABEL[severity]}</span>;
}

const STATUS_STYLE: Readonly<Record<FindingStatus, string>> = {
  open: "sl-chip",
  accepted: "sl-chip",
  false_positive: "sl-chip",
  fixed: "sl-chip sl-chip--ok",
};

export function StatusBadge({ status }: { readonly status: FindingStatus }): ReactNode {
  return <span className={STATUS_STYLE[status]}>{STATUS_LABEL[status]}</span>;
}

const GRADE_SIZE = { sm: "sl-grade sl-grade--s", lg: "sl-grade" } as const;

export function GradeBadge({ grade, size = "sm" }: { readonly grade: Grade; readonly size?: keyof typeof GRADE_SIZE }): ReactNode {
  return (
    <span className={`${GRADE_SIZE[size]} shrink-0`} data-grade={grade} aria-label={`Grade ${grade}`}>
      {grade}
    </span>
  );
}

const BUTTON_STYLE = {
  primary: "sl-btn sl-btn--primary",
  shade: "sl-btn",
  outline: "sl-btn sl-btn--outline",
  danger: "sl-btn sl-btn--danger",
} as const;

export type ButtonKind = keyof typeof BUTTON_STYLE;

/** primary is the lamp button: one per view, for the main job. shade is the default for the rest. */
export const buttonClass = (kind: ButtonKind = "primary"): string => BUTTON_STYLE[kind];

export function ButtonLink({ href, kind = "primary", children }: { readonly href: string; readonly kind?: ButtonKind; readonly children: ReactNode }): ReactNode {
  return (
    <Link href={href} className={buttonClass(kind)}>
      {children}
    </Link>
  );
}

export const inputClass = "sl-input w-full";

export function Field({ label, hint, children }: { readonly label: string; readonly hint?: string; readonly children: ReactNode }): ReactNode {
  return (
    <label className="sl-field">
      <span className="sl-label">{label}</span>
      {children}
      {hint ? <span className="sl-help">{hint}</span> : null}
    </label>
  );
}

const NOTICE = {
  info: { box: "sl-notice", dot: "sl-dot" },
  error: { box: "sl-notice sl-notice--error", dot: "sl-dot sl-dot--critical" },
  ok: { box: "sl-notice sl-notice--ok", dot: "sl-dot sl-dot--ok" },
} as const;

export function Notice({ kind = "info", children }: { readonly kind?: keyof typeof NOTICE; readonly children: ReactNode }): ReactNode {
  return (
    <div className={NOTICE[kind].box} role={kind === "error" ? "alert" : "status"}>
      <span className={NOTICE[kind].dot} aria-hidden="true" />
      <span className="sl-notice__title">{children}</span>
    </div>
  );
}

export function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }): ReactNode {
  return (
    <div className="rounded-lg bg-bg-7 px-6 py-12 text-center contour">
      <p className="text-lg font-bold text-fg-1">{title}</p>
      {children ? <div className="mt-2 text-sm text-fg-3">{children}</div> : null}
    </div>
  );
}

/** A raised panel on bg-7 with the contour hairline. */
export const panelClass = "rounded-lg bg-bg-7 contour";

/** Rows inside a panel, split by bg-6 lines. */
export const rowsClass = "divide-y divide-bg-6 overflow-hidden rounded-lg bg-bg-7 contour";

/** A row link that fills with bg-6 on hover: instant in, eased out. */
export const rowLinkClass = "transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:duration-0";

export function SectionTitle({ children }: { readonly children: ReactNode }): ReactNode {
  return <h2 className="sl-label mb-3">{children}</h2>;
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
