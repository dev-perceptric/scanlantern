import type { ReactNode } from "react";

const STYLE: Readonly<Record<string, { readonly label: string; readonly className: string }>> = {
  queued: { label: "Waiting", className: "bg-line text-slate" },
  running: { label: "Running", className: "bg-lamp text-night" },
  done: { label: "Done", className: "bg-emerald-100 text-emerald-800" },
  failed: { label: "Failed", className: "bg-red-100 text-red-800" },
  canceled: { label: "Canceled", className: "bg-line text-slate" },
};

export function ScanStatus({ status }: { readonly status: string }): ReactNode {
  const style = STYLE[status] ?? { label: status, className: "bg-line text-slate" };
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${style.className}`}>{style.label}</span>;
}
