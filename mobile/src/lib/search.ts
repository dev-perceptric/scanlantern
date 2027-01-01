import { textOf } from "./page";
import type { Scan } from "./types";

const plain = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** True when every typed word is somewhere in the name, the page text or the codes. */
export function matches(scan: Scan, query: string): boolean {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = plain([scan.title, textOf(scan), ...scan.codes.map((code) => code.value)].join("\n"));
  return words.every((word) => text.includes(word));
}
