import Link from "next/link";
import type { ReactNode } from "react";
import { SEVERITY_ICON, type LucideIcon } from "@/components/icons";
import { IconTile } from "@/components/ui";
import { SEVERITY_LABEL, type Severity } from "@/lib/findings";
import { MAX_SCORE, healthBand, type HealthTone } from "@/lib/health";

/** Half-circle gauge: a radius-80 arc centered at (100, 100) in a 200 by 116 box, with room below for the end labels. */
const GAUGE_WIDTH = 200;
const GAUGE_HEIGHT = 116;
const GAUGE_STROKE = 14;
const GAUGE_LEFT_X = 20;
const GAUGE_RIGHT_X = 180;
const GAUGE_CENTER_X = 100;
const SCORE_BASELINE_Y = 92;
const GAUGE = {
  width: GAUGE_WIDTH, height: GAUGE_HEIGHT, stroke: GAUGE_STROKE, arc: "M 20 100 A 80 80 0 0 1 180 100", leftX: GAUGE_LEFT_X, rightX: GAUGE_RIGHT_X, labelY: GAUGE_HEIGHT, centerX: GAUGE_CENTER_X, scoreY: SCORE_BASELINE_Y,
} as const;

const TONE_STROKE: Readonly<Record<HealthTone, string>> = {
  ok: "stroke-ok", medium: "stroke-medium", high: "stroke-high", critical: "stroke-critical",
};
const TONE_FILL: Readonly<Record<HealthTone, string>> = {
  ok: "fill-ok", medium: "fill-medium", high: "fill-high", critical: "fill-critical",
};

/** The 0 to 100 health score as a half-circle that fills up, with the number in the middle. */
export function HealthGauge({ score }: { readonly score: number }): ReactNode {
  const band = healthBand(score);
  return (
    <div className="mx-auto w-full max-w-[300px] text-center">
      <svg viewBox={`0 0 ${GAUGE.width} ${GAUGE.height}`} className="block w-full" role="img" aria-label={`Health score ${score} out of ${MAX_SCORE}: ${band.label}`}>
        <path d={GAUGE.arc} pathLength={MAX_SCORE} fill="none" strokeWidth={GAUGE.stroke} strokeLinecap="round" className="stroke-bg-5" />
        {score > 0 ? (
          <path d={GAUGE.arc} pathLength={MAX_SCORE} fill="none" strokeWidth={GAUGE.stroke} strokeLinecap="round" strokeDasharray={`${score} ${MAX_SCORE}`} className={`${TONE_STROKE[band.tone]} sl-gauge-fill`} />
        ) : null}
        <text x={GAUGE.centerX} y={GAUGE.scoreY} textAnchor="middle" className={`text-[44px] font-bold tabular-nums ${TONE_FILL[band.tone]}`}>
          {score}
        </text>
        <text x={GAUGE.leftX} y={GAUGE.labelY} textAnchor="middle" className="fill-fg-4 font-mono text-[10px]">
          0
        </text>
        <text x={GAUGE.rightX} y={GAUGE.labelY} textAnchor="middle" className="fill-fg-4 font-mono text-[10px]">
          {MAX_SCORE}
        </text>
      </svg>
      <p className="mt-1 text-fg-1">{band.label}</p>
    </div>
  );
}

type TileSeverity = Exclude<Severity, "info">;
const TILES: readonly TileSeverity[] = ["critical", "high", "medium", "low"];

const TILE_TEXT: Readonly<Record<TileSeverity, string>> = {
  critical: "text-critical", high: "text-high", medium: "text-medium", low: "text-low",
};

/** One tile per severity: its shape icon, the open count in its color, and a thin bar in that color along the bottom. Empty ones go quiet. */
export function RiskTiles({ counts }: { readonly counts: Readonly<Partial<Record<Severity, number>>> }): ReactNode {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {TILES.map((severity) => {
        const count = counts[severity] ?? 0;
        return (
          <Link
            key={severity}
            href={`/app/findings?status=open&severity=${severity}`}
            className="group relative flex h-40 flex-col justify-between overflow-hidden rounded-lg bg-bg-7 p-4 contour transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:duration-0 sm:h-44"
          >
            <span className="flex items-center justify-between">
              <span className={`text-sm font-semibold ${count ? TILE_TEXT[severity] : "text-fg-4"}`}>{SEVERITY_LABEL[severity]}</span>
              <IconTile icon={SEVERITY_ICON[severity]} tone={count ? severity : "default"} size="s" />
            </span>
            <span className={`font-mono text-6xl font-semibold tabular-nums leading-none ${count ? TILE_TEXT[severity] : "text-fg-6"}`}>{count}</span>
            {count ? <span className={`absolute inset-x-0 bottom-0 h-1 bg-current ${TILE_TEXT[severity]}`} aria-hidden="true" /> : null}
          </Link>
        );
      })}
    </div>
  );
}

/** A slim bar with a label on the left and a number on the right. */
export function StatBar({ href, label, value, icon: Icon, good = false }: { readonly href: string; readonly label: string; readonly value: number; readonly icon: LucideIcon; readonly good?: boolean }): ReactNode {
  return (
    <Link
      href={href}
      className={`flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm contour transition-colors duration-[var(--dur-out)] hover:duration-0 ${good && value ? "bg-ok/10 text-ok hover:bg-ok/15" : "bg-bg-7 text-fg-2 hover:bg-bg-6"}`}
    >
      <span className="flex items-center gap-2.5">
        <Icon size={17} strokeWidth={2} aria-hidden="true" className={good && value ? "" : "text-fg-4"} />
        {label}
      </span>
      <span className="font-mono tabular-nums">{value}</span>
    </Link>
  );
}
