import Link from "next/link";
import type { ReactNode } from "react";
import { Telescope } from "lucide-react";
import { addSubdomain } from "@/app/app/actions";
import { SectionTitle, buttonClass, panelClass, rowsClass } from "@/components/ui";
import type { SubdomainRow } from "@/lib/queries";
import { canScan } from "@/lib/subdomains";

/** What a person can do with one live name: open it if it's watched, add it if we can scan it. */
function RowAction({ item, editable }: { readonly item: SubdomainRow; readonly editable: boolean }): ReactNode {
  if (item.watchedTargetId)
    return (
      <Link href={`/app/targets/${item.watchedTargetId}`} className="sl-link text-sm">
        Watching
      </Link>
    );
  if (!canScan(item.addresses)) return <span className="text-xs text-fg-4">Private address</span>;
  if (!editable) return null;
  return (
    <form action={addSubdomain}>
      <input type="hidden" name="subdomainId" value={item.id} />
      <button type="submit" className={`${buttonClass("shade")} sl-btn--compact`} aria-label={`Add ${item.host} as a target`}>
        Add
      </button>
    </form>
  );
}

function Address({ addresses }: { readonly addresses: readonly string[] }): ReactNode {
  const more = addresses.length > 1 ? ` +${addresses.length - 1}` : "";
  return (
    <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-4 sm:w-44 sm:flex-none sm:text-right" title={addresses.join(", ")}>
      {addresses[0]}
      {more}
    </span>
  );
}

/** Names found under a main domain. Live ones are listed; ones that no longer point anywhere are folded away. */
export function SubdomainList({ host, items, editable }: { readonly host: string; readonly items: readonly SubdomainRow[]; readonly editable: boolean }): ReactNode {
  const live = items.filter((item) => item.addresses.length);
  const dead = items.filter((item) => !item.addresses.length);
  return (
    <section id="subdomains" className="mt-12 scroll-mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <SectionTitle icon={Telescope}>Subdomains</SectionTitle>
        {items.length ? (
          <p className="mb-3 text-sm text-fg-4">
            {live.length} live of {items.length} found
          </p>
        ) : null}
      </div>
      <p className="mb-4 max-w-[68ch] text-sm text-fg-3">
        Names under {host} that show up in public certificate logs and DNS data. We search again on every scan and email you when a new live one appears.
      </p>
      {!items.length ? <p className={`px-4 py-6 text-fg-3 ${panelClass}`}>We'll list subdomains after the next scan.</p> : null}
      {live.length ? (
        <ul className={rowsClass}>
          {live.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5">
              <span className="min-w-0 basis-full truncate font-mono text-sm text-fg-1 sm:basis-0 sm:flex-1">{item.host}</span>
              {item.isNew ? <span className="sl-chip sl-chip--lamp">New</span> : null}
              <Address addresses={item.addresses} />
              <span className="flex justify-end sm:w-24">
                <RowAction item={item} editable={editable} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {items.length && !live.length ? <p className={`px-4 py-6 text-fg-3 ${panelClass}`}>None of the names we found point to an address right now.</p> : null}
      {dead.length ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-fg-3 hover:text-fg-1">
            {dead.length} old name{dead.length === 1 ? "" : "s"} that don't point anywhere now
          </summary>
          <ul className="mt-3 columns-1 gap-6 font-mono text-xs text-fg-4 sm:columns-2 lg:columns-3">
            {dead.map((item) => (
              <li key={item.id} className="truncate py-0.5">
                {item.host}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {editable && live.length ? <p className="mt-4 text-xs text-fg-4">Adding a name starts a scan right away. Only add names you own or have permission to test.</p> : null}
    </section>
  );
}
