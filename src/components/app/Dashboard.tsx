import Link from "next/link";
import type { ReactNode } from "react";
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

const TILE_STYLE: Readonly<Record<TileSeverity, { readonly box: string; readonly text: string }>> = {
  critical: { box: "bg-critical/15 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--critical)_35%,transparent)]", text: "text-critical" },
  high: { box: "bg-high/15 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--high)_35%,transparent)]", text: "text-high" },
  medium: { box: "bg-medium/15 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--medium)_35%,transparent)]", text: "text-medium" },
  low: { box: "bg-low/15 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--low)_35%,transparent)]", text: "text-low" },
};

/** One tall colored tile per severity with the open count. Empty ones go grey. */
export function RiskTiles({ counts }: { readonly counts: Readonly<Partial<Record<Severity, number>>> }): ReactNode {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {TILES.map((severity) => {
        const count = counts[severity] ?? 0;
        const style = count ? TILE_STYLE[severity] : { box: "bg-bg-7 contour", text: "text-fg-5" };
        return (
          <Link
            key={severity}
            href={`/app/findings?status=open&severity=${severity}`}
            className={`flex h-36 flex-col justify-between rounded-lg p-4 transition-[filter] duration-[var(--dur-out)] hover:brightness-125 hover:duration-0 sm:h-44 ${style.box}`}
          >
            <span className={`sl-label ${count ? style.text : ""}`}>{SEVERITY_LABEL[severity]}</span>
            <span className={`text-6xl font-bold tabular-nums leading-none ${style.text}`}>{count}</span>
          </Link>
        );
      })}
    </div>
  );
}

/** A slim bar with a label on the left and a number on the right. */
export function StatBar({ href, label, value, good = false }: { readonly href: string; readonly label: string; readonly value: number; readonly good?: boolean }): ReactNode {
  return (
    <Link
      href={href}
      className={`flex items-center justify-between rounded-lg px-4 py-3 text-sm transition-colors duration-[var(--dur-out)] hover:duration-0 ${good && value ? "bg-ok/10 text-ok hover:bg-ok/15" : "bg-bg-7 text-fg-2 contour hover:bg-bg-6"}`}
    >
      <span>{label}</span>
      <span className="font-mono tabular-nums">{value}</span>
    </Link>
  );
}
