// Words and colors for file scan results. Safe to use in client components.
export type FileVerdictName = "clean" | "risky" | "malicious";
export type FindingLevelName = "malicious" | "risky" | "info";

export const VERDICT_LABEL: Readonly<Record<FileVerdictName, string>> = { clean: "Clean", risky: "Risky", malicious: "Malicious" };
export const VERDICT_TEXT: Readonly<Record<FileVerdictName, string>> = {
  clean: "No virus or risky content found.",
  risky: "No known virus, but something in the file needs a careful look before anyone opens it.",
  malicious: "This file is known malware or matches a malware rule. Don't open it.",
};
export const VERDICT_CHIP: Readonly<Record<FileVerdictName, string>> = { clean: "sl-chip sl-chip--ok", risky: "sl-chip sl-chip--high", malicious: "sl-chip sl-chip--critical" };
export const LEVEL_LABEL: Readonly<Record<FindingLevelName, string>> = { malicious: "Malicious", risky: "Risky", info: "Note" };
export const LEVEL_CHIP: Readonly<Record<FindingLevelName, string>> = { malicious: "sl-chip sl-chip--critical", risky: "sl-chip sl-chip--high", info: "sl-chip" };
export const SOURCE_LABEL: Readonly<Record<string, string>> = { api: "API upload", url: "API, from a URL", app: "Uploaded here" };

const UNITS = ["bytes", "KB", "MB", "GB"] as const;
const STEP = 1024;

export function fileSize(bytes: number | null): string {
  if (bytes === null) return "";
  const power = Math.min(Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(STEP)), UNITS.length - 1);
  const value = bytes / STEP ** power;
  return `${power ? value.toFixed(1) : value} ${UNITS[power]}`;
}
