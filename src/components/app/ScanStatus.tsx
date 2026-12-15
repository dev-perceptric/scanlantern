import type { ReactNode } from "react";

const STYLE: Readonly<Record<string, { readonly label: string; readonly className: string }>> = {
  queued: { label: "Waiting", className: "sl-chip" },
  running: { label: "Running", className: "sl-chip sl-chip--lamp" },
  done: { label: "Done", className: "sl-chip sl-chip--ok" },
  failed: { label: "Failed", className: "sl-chip sl-chip--critical" },
  canceled: { label: "Canceled", className: "sl-chip" },
};

export function ScanStatus({ status }: { readonly status: string }): ReactNode {
  const style = STYLE[status] ?? { label: status, className: "sl-chip" };
  return <span className={style.className}>{style.label}</span>;
}
