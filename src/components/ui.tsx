import Link from "next/link";
import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { SEVERITY_ICON, STATUS_ICON, type LucideIcon } from "@/components/icons";
import { SEVERITY_LABEL, STATUS_LABEL, type FindingStatus, type Severity } from "@/lib/findings";
import type { Grade } from "@/lib/grade";

const MARK_SIZE = 22;
/** Icon sizes inside an IconTile, in pixels, by tile size. */
const TILE_ICON_PX = { s: Number("15"), m: Number("18"), l: Number("22") } as const;

/** The lantern mark: a lamp-yellow lantern with a dark flame, under a handle. */
export function LanternMark({ size = MARK_SIZE }: { readonly size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0 drop-shadow-[0_0_8px_color-mix(in_oklab,var(--lamp)_45%,transparent)]">
      <path d="M8.5 5.5a3.5 3.5 0 0 1 7 0" fill="none" stroke="var(--fg-3)" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="4.5" y="6.5" width="15" height="15" rx="4.5" fill="var(--lamp)" />
      <path d="M12 9.8c1.9 1.6 2.6 3 2.6 4.3a2.6 2.6 0 0 1-5.2 0c0-1.3.7-2.7 2.6-4.3Z" fill="var(--on-signal)" />
    </svg>
  );
}

/** Wordmark: the lantern, then ScanLantern in DINish 800. */
export function Logo(): ReactNode {
  return (
    <span className="inline-flex items-center gap-2.5 text-[19px] font-extrabold tracking-tight text-fg-1">
      <LanternMark />
      ScanLantern
    </span>
  );
}

export function SeverityBadge({ severity }: { readonly severity: Severity }): ReactNode {
  const Icon = SEVERITY_ICON[severity];
  return (
    <span className={`sl-sev sl-sev--${severity}`}>
      <Icon aria-hidden="true" strokeWidth={2.2} />
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

const STATUS_STYLE: Readonly<Record<FindingStatus, string>> = {
  open: "sl-chip",
  accepted: "sl-chip sl-chip--low",
  false_positive: "sl-chip",
  fixed: "sl-chip sl-chip--ok",
};

export function StatusBadge({ status }: { readonly status: FindingStatus }): ReactNode {
  const Icon = STATUS_ICON[status];
  return (
    <span className={STATUS_STYLE[status]}>
      <Icon aria-hidden="true" strokeWidth={2.2} />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** An icon in a soft square. Tone picks the color. */
export function IconTile({ icon: Icon, tone = "default", size = "m" }: { readonly icon: LucideIcon; readonly tone?: "default" | "lamp" | Severity | "ok"; readonly size?: "s" | "m" | "l" }): ReactNode {
  return (
    <span className={`sl-icon-tile sl-icon-tile--${tone} ${size === "m" ? "" : `sl-icon-tile--${size}`}`} aria-hidden="true">
      <Icon size={TILE_ICON_PX[size]} strokeWidth={1.9} />
    </span>
  );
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
  ghost: "sl-btn sl-btn--ghost",
} as const;

export type ButtonKind = keyof typeof BUTTON_STYLE;

/** primary is the lamp button: one per view, for the main job. shade is the default for the rest. */
export const buttonClass = (kind: ButtonKind = "primary"): string => BUTTON_STYLE[kind];

export function ButtonLink({ href, kind = "primary", icon: Icon, children }: { readonly href: string; readonly kind?: ButtonKind; readonly icon?: LucideIcon; readonly children: ReactNode }): ReactNode {
  return (
    <Link href={href} className={buttonClass(kind)}>
      {Icon ? <Icon aria-hidden="true" strokeWidth={2} /> : null}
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
  info: { box: "sl-notice", icon: Info },
  error: { box: "sl-notice sl-notice--error", icon: CircleAlert },
  ok: { box: "sl-notice sl-notice--ok", icon: CircleCheck },
  lamp: { box: "sl-notice sl-notice--lamp", icon: Info },
} as const;

export function Notice({ kind = "info", children }: { readonly kind?: keyof typeof NOTICE; readonly children: ReactNode }): ReactNode {
  const Icon = NOTICE[kind].icon;
  return (
    <div className={NOTICE[kind].box} role={kind === "error" ? "alert" : "status"}>
      <Icon aria-hidden="true" strokeWidth={2} />
      <span className="sl-notice__title">{children}</span>
    </div>
  );
}

/** An empty state: the icon under a small pool of lamp light, a title, and what to do next. */
export function Empty({ title, icon, children }: { readonly title: string; readonly icon?: LucideIcon; readonly children?: ReactNode }): ReactNode {
  return (
    <div className="sl-glow overflow-hidden rounded-lg bg-bg-7 px-6 py-14 text-center contour [--glow-y:0%]">
      <div className="sl-rings pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />
      {icon ? (
        <div className="mb-5 flex justify-center">
          <IconTile icon={icon} tone="lamp" size="l" />
        </div>
      ) : null}
      <p className="title-3 text-fg-1">{title}</p>
      {children ? <div className="mx-auto mt-2 max-w-md text-fg-3">{children}</div> : null}
    </div>
  );
}

/** A raised panel on bg-7 with the contour hairline. */
export const panelClass = "rounded-lg bg-bg-7 contour";

/** Rows inside a panel, split by bg-6 lines. */
export const rowsClass = "divide-y divide-bg-6 overflow-hidden rounded-lg bg-bg-7 contour";

/** A row link that fills with bg-6 on hover: instant in, eased out. */
export const rowLinkClass = "transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:duration-0";

export function SectionTitle({ icon: Icon, children }: { readonly icon?: LucideIcon; readonly children: ReactNode }): ReactNode {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold leading-6 text-fg-1">
      {Icon ? <Icon size={17} strokeWidth={2} className="shrink-0 text-fg-4" aria-hidden="true" /> : null}
      {children}
    </h2>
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
