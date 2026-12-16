"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { THEME_STORAGE_KEY as STORAGE_KEY } from "./theme-script";

const SWITCH_MS = 300;
const CHOICES = [
  { value: "system", short: "Auto", label: "Match my device", icon: Monitor },
  { value: "light", short: "Day", label: "Day (light)", icon: Sun },
  { value: "dark", short: "Night", label: "Night (dark)", icon: Moon },
] as const;
type Choice = (typeof CHOICES)[number]["value"];

const listeners = new Set<() => void>();

const isChoice = (value: string | null): value is Choice => CHOICES.some((choice) => choice.value === value);

function readChoice(): Choice {
  const saved = localStorage.getItem(STORAGE_KEY);
  return isChoice(saved) ? saved : "system";
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function choose(choice: Choice): void {
  const root = document.documentElement;
  const system = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  root.classList.add("sl-theme-switching");
  if (choice === "system") localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, choice);
  root.dataset.theme = choice === "system" ? system : choice;
  window.setTimeout(() => root.classList.remove("sl-theme-switching"), SWITCH_MS);
  listeners.forEach((listener) => listener());
}

/** Three-way switch: device, day, night. Compact shows icons only. */
export function ThemeToggle({ compact = false }: { readonly compact?: boolean }): ReactNode {
  const current = useSyncExternalStore(subscribe, readChoice, () => "system" as Choice);
  return (
    <div className="sl-seg" role="group" aria-label="Color theme">
      {CHOICES.map(({ value, short, label, icon: Icon }) => (
        <button key={value} type="button" aria-pressed={current === value} title={label} aria-label={compact ? label : undefined} onClick={() => choose(value)} className={compact ? "!px-2" : ""}>
          <Icon aria-hidden="true" />
          {compact ? null : <span>{short}</span>}
        </button>
      ))}
    </div>
  );
}
