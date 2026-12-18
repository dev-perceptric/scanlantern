import type { ReactNode } from "react";
import { ExternalLink, Ticket } from "lucide-react";
import { SectionTitle, buttonClass } from "@/components/ui";
import type { FindingTicket, TicketLink, TicketState } from "@/lib/tickets";
import { TRACKER_LABEL } from "@/lib/trackers";
import { createTicket } from "@/app/app/ticket-actions";

const STATE_CHIP: Readonly<Record<TicketState, { readonly label: string; readonly className: string }>> = {
  pending: { label: "Being made", className: "sl-chip sl-chip--lamp" },
  open: { label: "Open", className: "sl-chip sl-chip--high" },
  closed: { label: "Closed", className: "sl-chip sl-chip--ok" },
  deleted: { label: "Deleted", className: "sl-chip" },
};

function TicketLine({ ticket }: { readonly ticket: FindingTicket }): ReactNode {
  const chip = STATE_CHIP[ticket.state];
  const failed = ticket.state === "pending" && !ticket.busy && ticket.error;
  return (
    <li className="space-y-1">
      <p className="flex flex-wrap items-center gap-2">
        <span className="text-fg-2">{TRACKER_LABEL[ticket.kind]}</span>
        {ticket.url ? (
          <a href={ticket.url} target="_blank" rel="noreferrer" className="sl-link inline-flex items-center gap-1 font-mono">
            {ticket.key} <ExternalLink size={13} aria-hidden="true" />
          </a>
        ) : null}
        <span className={failed ? "sl-chip sl-chip--critical" : chip.className}>{failed ? "Couldn't make it" : chip.label}</span>
      </p>
      {ticket.state === "deleted" ? <p className="text-xs text-fg-4">The ticket was deleted in {TRACKER_LABEL[ticket.kind]}. We won't make another on our own.</p> : null}
      {failed ? <p className="text-xs text-fg-4">{ticket.error}</p> : null}
    </li>
  );
}

/** Tickets for one finding, and a Create ticket button for each connected tracker that has none. */
export function FindingTickets({ findingId, links, tickets, editable, open }: { readonly findingId: string; readonly links: readonly TicketLink[]; readonly tickets: readonly FindingTicket[]; readonly editable: boolean; readonly open: boolean }): ReactNode {
  const ready = links.filter((link) => link.status !== "setup");
  if (!ready.length && !tickets.length) return null;
  const retry = (link: TicketLink): boolean => tickets.some((ticket) => ticket.linkId === link.id && ticket.state === "pending" && !ticket.busy);
  const buttons = ready.filter((link) => !tickets.some((ticket) => ticket.linkId === link.id) || retry(link));
  return (
    <section id="tickets" className="scroll-mt-24">
      <SectionTitle icon={Ticket}>Tickets</SectionTitle>
      {tickets.length ? (
        <ul className="mb-3 space-y-3 text-sm">
          {tickets.map((ticket) => (
            <TicketLine key={ticket.id} ticket={ticket} />
          ))}
        </ul>
      ) : null}
      {editable && open
        ? buttons.map((link) => (
            <form key={link.id} action={createTicket} className="mb-2">
              <input type="hidden" name="findingId" value={findingId} />
              <input type="hidden" name="kind" value={link.kind} />
              <button type="submit" className={buttonClass("shade")}>
                <Ticket aria-hidden="true" />
                {retry(link) ? `Try ${TRACKER_LABEL[link.kind]} again` : `Create ${TRACKER_LABEL[link.kind]} ticket`}
              </button>
            </form>
          ))
        : null}
      {!tickets.length && !open ? <p className="text-sm text-fg-4">Tickets are made for open findings only.</p> : null}
    </section>
  );
}
