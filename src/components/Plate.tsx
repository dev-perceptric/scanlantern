import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/**
 * Plates: colored panels lit by a "lantern". The background is a grid of mono characters whose
 * density falls off from a light source, with soft beams and rings, so every plate glows from a
 * different spot. Product cards float on top, stacked and offset.
 */

export type PlateTone = "blue" | "lilac" | "lime" | "ink";

/** Characters from dark to bright. The first is a non-breaking space so SVG keeps the gap. */
const RAMP = ["\u00a0", "·", ".", ":", "-", "=", "+", "*", "#"] as const;

const COLS = 72;
const ROWS = 30;
const FONT = 11;
const LINE = 14;
/** A mono character is about 0.6 of the font size wide. */
const MONO_WIDTH = 0.6;
const CHAR_W = FONT * MONO_WIDTH;
/** Rows are taller than characters are wide, so stretch x to keep the glow round. */
const ASPECT = (COLS * CHAR_W) / (ROWS * LINE);
const FALLOFF = 0.95;
const BEAM_WEIGHT = 0.28;
const RING_WEIGHT = 0.12;
const RING_FREQ = 26;
const NOISE_WEIGHT = 0.16;
const BASE = 0.58;
const HASH_A = 12.9898;
const HASH_B = 78.233;
const HASH_C = 43758.5453;
const HALF = 0.5;

/** A repeatable 0..1 noise value for a cell, so the server and every visit draw the same plate. */
const noise = (row: number, col: number, seed: number): number => {
  const value = Math.sin(row * HASH_A + col * HASH_B + seed) * HASH_C;
  return value - Math.floor(value);
};

/** One string per row of the character field. */
export function glowRows(light: readonly [number, number], beams: number, seed: number): readonly string[] {
  const [lx, ly] = light;
  return Array.from({ length: ROWS }, (_, row) =>
    Array.from({ length: COLS }, (_, col) => {
      const dx = (col / COLS - lx) * ASPECT;
      const dy = row / ROWS - ly;
      const distance = Math.hypot(dx, dy);
      const beam = HALF + HALF * Math.cos(Math.atan2(dy, dx) * beams);
      const ring = HALF + HALF * Math.cos(distance * RING_FREQ);
      const glow = (1 - distance * FALLOFF) * (BASE + BEAM_WEIGHT * beam + RING_WEIGHT * ring) + (noise(row, col, seed) - HALF) * NOISE_WEIGHT;
      const level = Math.round(Math.min(1, Math.max(0, glow)) * (RAMP.length - 1));
      return RAMP[level];
    }).join(""),
  );
}

function Glow({ light, beams, seed }: { readonly light: readonly [number, number]; readonly beams: number; readonly seed: number }): ReactNode {
  const rows = glowRows(light, beams, seed);
  return (
    <svg className="w-glow" viewBox={`0 0 ${COLS * CHAR_W} ${ROWS * LINE}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      {rows.map((text, index) => (
        <text key={`${seed}-${index}`} x={0} y={(index + 1) * LINE} fontSize={FONT}>
          {text}
        </text>
      ))}
    </svg>
  );
}

interface PlateProps {
  readonly tone: PlateTone;
  /** Where the lantern sits, as fractions of width and height. */
  readonly light: readonly [number, number];
  readonly beams?: number;
  readonly seed?: number;
  readonly label: string;
  readonly className?: string;
  /** How wide the stack of cards may grow: a card column, or the whole plate. */
  readonly width?: "card" | "full";
  readonly children: ReactNode;
}

const DEFAULT_BEAMS = 7;

export function Plate({ tone, light, beams = DEFAULT_BEAMS, seed = 1, label, className = "", width = "card", children }: PlateProps): ReactNode {
  return (
    <figure className={`w-lit w-lit--${tone} ${className}`}>
      <figcaption className="sr-only">{label}</figcaption>
      <Glow light={light} beams={beams} seed={seed} />
      <div className={width === "full" ? "w-lit__body w-lit__body--full" : "w-lit__body"}>{children}</div>
    </figure>
  );
}

/** A floating product card. Shift moves it sideways so a stack looks dealt by hand. */
export function LitCard({ icon: Icon, title, meta, shift = 0, note = false, children }: { readonly icon: LucideIcon; readonly title: string; readonly meta?: string; readonly shift?: number; readonly note?: boolean; readonly children: ReactNode }): ReactNode {
  return (
    <div className={note ? "w-lit__card w-lit__card--note" : "w-lit__card"} style={{ ["--shift" as string]: `${shift}px` }}>
      <div className="w-lit__head">
        <Icon size={15} aria-hidden="true" />
        <span className="flex-1">{title}</span>
        {meta ? <span className="w-caption">{meta}</span> : null}
      </div>
      <div className="w-lit__inner">{children}</div>
    </div>
  );
}

/** A small status tag inside a card. */
export function LitTag({ tone, children }: { readonly tone: "critical" | "high" | "medium" | "ok" | "new" | "plain"; readonly children: ReactNode }): ReactNode {
  return <span className={`w-lit__tag w-lit__tag--${tone}`}>{children}</span>;
}

const STRIP_SEED_STEP = 3;

/** A short glowing band for the top of a card, with one icon in the middle. */
export function GlowStrip({ tone, icon: Icon, index }: { readonly tone: PlateTone; readonly icon: LucideIcon; readonly index: number }): ReactNode {
  return (
    <div className={`w-lit__strip w-lit--${tone}`} aria-hidden="true">
      <Glow light={[HALF, HALF]} beams={DEFAULT_BEAMS + index} seed={index * STRIP_SEED_STEP + 1} />
      <span className="w-lit__strip-icon">
        <Icon size={22} />
      </span>
    </div>
  );
}
