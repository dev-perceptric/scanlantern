"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const ID_LENGTH = 8;

// A database id in a path segment. Matches "a7dd2f68-ccea-401d-b8e6-2ec3494bf0ab". Rejects "targets".
// https://regex101.com/r/5yQ1mB/1
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Runs of anything that is not a letter or digit. Matches " " in "Acme Dental". Rejects "acme".
// https://regex101.com/r/Xq0b3T/1
const NOT_WORD = /[^a-z0-9]+/g;

// A hyphen at either end. Matches "-" in "-acme-". Rejects "acme".
// https://regex101.com/r/0Tz8sW/1
const EDGE_HYPHENS = /^-+|-+$/g;

// The app prefix at the start of a path. Matches "/app" in "/app/targets". Rejects "/apps".
// https://regex101.com/r/q8Lw2N/1
const APP_PREFIX = /^\/app(?=\/|$)/;

const slug = (name: string): string => name.toLowerCase().replace(NOT_WORD, "-").replace(EDGE_HYPHENS, "") || "workspace";

const shortPath = (pathname: string): string =>
  pathname
    .replace(APP_PREFIX, "")
    .split("/")
    .map((part) => (UUID.test(part) ? part.slice(0, ID_LENGTH) : part))
    .join("/");

/** A terminal-style line at the top of every app page: which workspace you are in and where. */
export function PathBar({ workspace }: { readonly workspace: string }): ReactNode {
  const pathname = usePathname();
  return (
    <p className="sl-path no-print" aria-hidden="true">
      <span className="text-ok">{slug(workspace)}</span>
      <span className="text-fg-5">:</span>
      <span className="text-low">~{shortPath(pathname)}</span>
      <span className="text-fg-5">$</span>
    </p>
  );
}
