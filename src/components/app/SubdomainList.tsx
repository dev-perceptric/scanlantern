import Link from "next/link";
import type { ReactNode } from "react";
import { Eye, Lock, MapPin, MoreHorizontal, Plus, Telescope } from "lucide-react";
import { addSubdomain } from "@/app/app/actions";
import { buttonClass } from "@/components/ui";
import type { SubdomainRow } from "@/lib/queries";
import { canScan } from "@/lib/subdomains";
import { Cell, Section, Sheet, TitleCell, type Column } from "./Kit";

const COLUMNS: readonly Column[] = [
  { label: "Subdomain", icon: Telescope },
  { label: "Address", icon: MapPin, width: "220px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "140px" },
];

/** What a person can do with one live name: open it if it's watched, add it if we can scan it. */
function RowAction({ item, editable }: { readonly item: SubdomainRow; readonly editable: boolean }): ReactNode {
  if (item.watchedTargetId)
    return (
      <Link href={`/app/targets/${item.watchedTargetId}`} className="sl-link inline-flex items-center gap-1.5 text-[13px]">
        <Eye size={14} aria-hidden="true" />
        Watching
      </Link>
    );
  if (!canScan(item.addresses))
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-fg-4">
        <Lock size={13} aria-hidden="true" />
        Private address
      </span>
    );
  if (!editable) return null;
  return (
    <form action={addSubdomain} className="inline-block">
      <input type="hidden" name="subdomainId" value={item.id} />
      <button type="submit" className={`${buttonClass("shade")} sl-btn--compact`} aria-label={`Add ${item.host} as a target`}>
        <Plus aria-hidden="true" />
        Add
      </button>
    </form>
  );
}

function Address({ addresses }: { readonly addresses: readonly string[] }): ReactNode {
  const more = addresses.length > 1 ? ` +${addresses.length - 1}` : "";
  return (
    <span className="block truncate" title={addresses.join(", ")}>
      {addresses[0]}
      {more}
    </span>
  );
}

function emptyText(found: number): string | undefined {
  if (!found) return "We'll list subdomains after the next scan.";
  return "None of the names we found point to an address right now.";
}

/** Names found under a main domain. Live ones are listed; ones that no longer point anywhere are folded away. */
export function SubdomainList({ host, items, editable }: { readonly host: string; readonly items: readonly SubdomainRow[]; readonly editable: boolean }): ReactNode {
  const live = items.filter((item) => item.addresses.length);
  const dead = items.filter((item) => !item.addresses.length);
  return (
    <Section id="subdomains" icon={Telescope} title="Subdomains" meta={items.length ? `${live.length} live of ${items.length} found` : undefined}>
      <p className="mb-3 text-[13px] text-fg-4">
        Names under {host} from public certificate logs and DNS. We look again on every scan and email you when a new live one shows up.
      </p>
      <Sheet columns={COLUMNS} label="Subdomains" minWidth="560px" empty={live.length ? undefined : emptyText(items.length)}>
        {live.map((item) => (
          <tr key={item.id}>
            <TitleCell>
              <span className="inline-flex flex-wrap items-center gap-2 font-mono text-[12.5px]">
                {item.host}
                {item.isNew ? <span className="sl-chip sl-chip--lamp">New</span> : null}
              </span>
            </TitleCell>
            <Cell mono muted>
              <Address addresses={item.addresses} />
            </Cell>
            <Cell align="right">
              <RowAction item={item} editable={editable} />
            </Cell>
          </tr>
        ))}
      </Sheet>
      {dead.length ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-[13px] text-fg-3 hover:text-fg-1">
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
      {editable && live.length ? <p className="mt-3 text-xs text-fg-4">Adding a name starts a scan right away. Only add names you own or may test.</p> : null}
    </Section>
  );
}
