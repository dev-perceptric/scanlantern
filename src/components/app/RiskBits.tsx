import type { ReactNode } from "react";
import { Flame, Tag } from "lucide-react";
import { MAX_TAGS } from "@/lib/risk";
import { buttonClass, inputClass } from "../ui";

/** EPSS at or above this, 10% odds of being exploited in the next 30 days, is shown hot. */
export const EPSS_HOT = 0.1;
const PERCENT = 100;
/** Below this percent, show one decimal place. */
const ONE_DECIMAL_BELOW = 10;
/** CVSS bands from the CVSS v3 spec. */
const CRITICAL_CVSS = 9;
const HIGH_CVSS = 7;
const MEDIUM_CVSS = 4;
const CVSS_BANDS = [
  { min: CRITICAL_CVSS, className: "text-critical" },
  { min: HIGH_CVSS, className: "text-high" },
  { min: MEDIUM_CVSS, className: "text-medium" },
] as const;

export const cvssClass = (score: number): string => CVSS_BANDS.find((band) => score >= band.min)?.className ?? "text-low";

export const epssText = (epss: number): string => {
  const percent = epss * PERCENT;
  return percent < 1 ? "<1%" : `${percent.toFixed(percent < ONE_DECIMAL_BELOW ? 1 : 0)}%`;
};

export const isHot = (epss: number | null, kev: boolean): boolean => kev || (epss ?? 0) >= EPSS_HOT;

export function TagChips({ tags }: { readonly tags: readonly string[] }): ReactNode {
  if (!tags.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <span key={tag} className="sl-chip">
          <Tag aria-hidden="true" />
          {tag}
        </span>
      ))}
    </span>
  );
}

/** CVSS score, colored by band. A dash when the scanner gave none. */
export function CvssCell({ score }: { readonly score: number | null }): ReactNode {
  if (score === null) return <span className="text-fg-5">–</span>;
  return <span className={`font-mono font-semibold tabular-nums ${cvssClass(score)}`}>{score.toFixed(1)}</span>;
}

/** EPSS odds, red with a flame when hot or on the CISA list of exploited bugs. */
export function EpssCell({ epss, kev }: { readonly epss: number | null; readonly kev: boolean }): ReactNode {
  if (epss === null && !kev) return <span className="text-fg-5">–</span>;
  const hot = isHot(epss, kev);
  return (
    <span className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${hot ? "text-critical" : "text-fg-3"}`} title={kev ? "On the CISA list of bugs attackers use today" : undefined}>
      {hot ? <Flame size={13} aria-hidden="true" /> : null}
      {epss === null ? "KEV" : epssText(epss)}
    </span>
  );
}

/** A small form to set tags, as a comma list. */
export function TagsForm({ action, name, value, tags, hint }: { readonly action: (form: FormData) => Promise<void>; readonly name: string; readonly value: string; readonly tags: readonly string[]; readonly hint: string }): ReactNode {
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name={name} value={value} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <input name="tags" defaultValue={tags.join(", ")} placeholder="prod, client: acme, pci" aria-label="Tags" className={inputClass} maxLength={400} />
        <button type="submit" className={buttonClass("shade")}>
          <Tag aria-hidden="true" />
          Save tags
        </button>
      </div>
      <p className="text-sm text-fg-4">{hint} Up to {MAX_TAGS}, split with commas.</p>
    </form>
  );
}
