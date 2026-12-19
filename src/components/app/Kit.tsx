import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "../icons";

/*
 * The in-app kit every screen is built from, so screens match in size and rhythm:
 * Section (titled block), Sheet (spreadsheet table), Props (Notion-style property list)
 * and StatStrip (one row of numbers split by hairlines, in place of card grids).
 */

/** A titled block: icon and title on the left, a count or link on the right, then the content. */
export function Section({ icon: Icon, title, meta, children, id }: { readonly icon?: LucideIcon; readonly title: string; readonly meta?: ReactNode; readonly children: ReactNode; readonly id?: string }): ReactNode {
  return (
    <section id={id} className="sl-section">
      <div className="sl-section__head">
        <h2 className="sl-section-title flex min-w-0 items-center gap-2">
          {Icon ? <Icon size={15} strokeWidth={2} aria-hidden="true" className="shrink-0 text-fg-4" /> : null}
          {title}
        </h2>
        {meta ? <div className="flex shrink-0 items-center gap-3 text-[13px] text-fg-4">{meta}</div> : null}
      </div>
      {children}
    </section>
  );
}

export type Align = "left" | "right" | "center";

const ALIGN: Readonly<Record<Align, string>> = { left: "text-left", right: "text-right", center: "text-center" };

export interface Column {
  readonly label: string;
  readonly icon?: LucideIcon;
  readonly align?: Align;
  /** A CSS width such as "120px" or "40%". Leave out to let the column grow. */
  readonly width?: string;
}

/** A spreadsheet-like table: gridlines, sticky header row with an icon per column, 13px cells. */
export function Sheet({ columns, children, empty, minWidth, label }: { readonly columns: readonly Column[]; readonly children: ReactNode; readonly empty?: ReactNode; readonly minWidth?: string; readonly label?: string }): ReactNode {
  return (
    <div className="sl-sheet-wrap">
      <table className="sl-sheet" style={minWidth ? { minWidth } : undefined} aria-label={label}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.label} scope="col" className={ALIGN[column.align ?? "left"]} style={column.width ? { width: column.width } : undefined}>
                <span className={`inline-flex items-center gap-1.5 ${column.align === "right" ? "flex-row-reverse" : ""}`}>
                  {column.icon ? <column.icon size={14} strokeWidth={2} aria-hidden="true" /> : null}
                  {column.label}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {empty ? <div className="sl-sheet-empty">{empty}</div> : null}
    </div>
  );
}

/** One cell. `mono` for hosts, ids and numbers; `num` right-aligns tabular numbers. */
export function Cell({ children, mono = false, num = false, align, muted = false, colSpan }: { readonly children?: ReactNode; readonly mono?: boolean; readonly num?: boolean; readonly align?: Align; readonly muted?: boolean; readonly colSpan?: number }): ReactNode {
  const classes = [num ? "sl-num text-right" : ALIGN[align ?? "left"], mono ? "font-mono text-[12.5px]" : "", muted ? "text-fg-4" : ""].filter(Boolean).join(" ");
  return (
    <td className={classes} colSpan={colSpan}>
      {children}
    </td>
  );
}

/** The cell that names the row, with an optional icon and a link to the row's page. */
export function TitleCell({ href, icon: Icon, children, sub }: { readonly href?: string; readonly icon?: LucideIcon; readonly children: ReactNode; readonly sub?: ReactNode }): ReactNode {
  const body = (
    <span className="flex min-w-0 items-start gap-2">
      {Icon ? <Icon size={15} strokeWidth={2} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-4" /> : null}
      <span className="min-w-0">
        <span className="block break-words font-medium text-fg-1">{children}</span>
        {sub ? <span className="block break-all font-mono text-[12px] text-fg-4">{sub}</span> : null}
      </span>
    </span>
  );
  return <td className="sl-sheet__title">{href ? <Link href={href} className="block">{body}</Link> : body}</td>;
}

/** A Notion-style property list: icon and label on the left, the value on the right. */
export function Props({ children }: { readonly children: ReactNode }): ReactNode {
  return <dl className="sl-props">{children}</dl>;
}

export function Prop({ icon: Icon, label, children }: { readonly icon: LucideIcon; readonly label: string; readonly children: ReactNode }): ReactNode {
  return (
    <div className="sl-prop">
      <dt>
        <Icon size={15} strokeWidth={2} aria-hidden="true" />
        {label}
      </dt>
      <dd>{children ?? <span className="text-fg-5">Empty</span>}</dd>
    </div>
  );
}

export type StatTone = "critical" | "high" | "medium" | "low" | "ok" | "lamp";

export interface StatItem {
  readonly label: string;
  readonly value: ReactNode;
  readonly icon: LucideIcon;
  readonly href?: string;
  readonly tone?: StatTone;
  readonly sub?: string;
}

/** Numbers in one row, split by hairlines. Toned numbers only take their color when they are above zero. */
export function StatStrip({ items }: { readonly items: readonly StatItem[] }): ReactNode {
  return (
    <dl className="sl-stats" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((item) => {
        const quiet = item.value === 0 || item.value === "0";
        const tone = item.tone && !quiet ? `sl-stat--${item.tone}` : "";
        const body = (
          <>
            <dt>
              <item.icon size={14} strokeWidth={2} aria-hidden="true" />
              {item.label}
            </dt>
            <dd data-zero={quiet ? "" : undefined}>{item.value}</dd>
            {item.sub ? <p className="sl-stat__sub">{item.sub}</p> : null}
          </>
        );
        return item.href ? (
          <Link key={item.label} href={item.href} className={`sl-stat sl-stat--link ${tone}`}>
            {body}
          </Link>
        ) : (
          <div key={item.label} className={`sl-stat ${tone}`}>
            {body}
          </div>
        );
      })}
    </dl>
  );
}
