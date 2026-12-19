import type { ReactNode } from "react";
import { AlertOctagon, Archive, BellRing, Bug, FileArchive, FileSpreadsheet, FileText, Image as ImageIcon, Radar, Repeat2, Server, TicketCheck } from "lucide-react";
import { LitCard, LitTag, Plate } from "@/components/Plate";

/* Example data only: every plate shows the made-up acme-dental.com workspace. */

const HOSTS = [
  { host: "www.acme-dental.com", note: "200 nginx", tag: null },
  { host: "staging.acme-dental.com", note: "Docker API on 2375", tag: "critical" },
  { host: "old-admin.acme-dental.com", note: "Login page, no HTTPS", tag: "high" },
  { host: "mail.acme-dental.com", note: "DMARC missing", tag: "medium" },
] as const;

/** Where each plate's lantern sits, as fractions of width and height. */
const at = (spec: string): readonly [number, number] => {
  const [x, y] = spec.split(" ").map(Number);
  return [x, y];
};
const LIGHT_TOP_RIGHT = at("0.82 0.12");
const LIGHT_CENTER = at("0.5 0.55");
const LIGHT_BOTTOM_LEFT = at("0.15 0.85");
const LIGHT_MIDDLE = at("0.5 0.42");

const SHIFT_S = 12;
const SHIFT_M = 24;
const SHIFT_L = 36;

export function SubdomainPlate(): ReactNode {
  return (
    <Plate tone="lilac" light={LIGHT_TOP_RIGHT} seed={2} label="Subdomains found for acme-dental.com, example data">
      <LitCard icon={Radar} title="New host found" meta="2 min ago" shift={SHIFT_M}>
        <div className="w-lit__row">
          <span className="w-lit__host">staging.acme-dental.com</span>
          <LitTag tone="new">New</LitTag>
        </div>
        <p className="w-lit__kicker mt-1">Found in certificate logs</p>
      </LitCard>
      <LitCard icon={Server} title="acme-dental.com" meta="12 hosts" shift={-SHIFT_S}>
        {HOSTS.map((item) => (
          <div key={item.host} className="w-lit__row">
            <span className="w-lit__host">{item.host}</span>
            {item.tag ? <LitTag tone={item.tag}>{item.note}</LitTag> : <span className="w-caption">{item.note}</span>}
          </div>
        ))}
      </LitCard>
    </Plate>
  );
}

const DOTS = 4;

function Dots({ on }: { readonly on: number }): ReactNode {
  return (
    <span className="w-lit__dots" aria-label={`${on} of ${DOTS}`}>
      {Array.from({ length: DOTS }, (_, index) => (
        <i key={index} className={index < on ? "on" : ""} />
      ))}
    </span>
  );
}

export function FindingsPlate(): ReactNode {
  return (
    <Plate tone="blue" light={LIGHT_CENTER} beams={9} seed={5} label="Findings across one workspace, example data">
      <LitCard icon={AlertOctagon} title="Worst host" meta="grade" shift={-SHIFT_L}>
        <div className="flex items-center gap-4">
          <span className="w-lit__grade bg-[#fff0f1] text-[var(--critical)]">F</span>
          <div className="min-w-0">
            <p className="w-lit__host">staging.acme-dental.com</p>
            <p className="w-lit__kicker mt-1">1 critical, 2 high</p>
          </div>
        </div>
      </LitCard>
      <LitCard icon={Bug} title="Most serious" meta="Nmap" shift={SHIFT_M}>
        <div className="flex items-center gap-2">
          <Dots on={4} />
          <span className="w-lit__kicker">Critical</span>
        </div>
        <p className="w-lit__title mt-2">Docker API open to the internet</p>
        <p className="w-lit__kicker mt-1">Port 2375, open 6 days</p>
      </LitCard>
      <LitCard icon={Repeat2} title="Most common" meta="Headers" shift={-SHIFT_S}>
        <div className="flex items-center gap-2">
          <Dots on={2} />
          <span className="w-lit__kicker">Low</span>
        </div>
        <p className="w-lit__title mt-2">No Content Security Policy</p>
        <p className="w-lit__kicker mt-1">7 hosts</p>
      </LitCard>
    </Plate>
  );
}

const TICKETS = [
  { title: "Docker API open on 2375", where: "Jira SEC-412", tag: "ok", state: "Closed" },
  { title: "TLS 1.0 still enabled", where: "Linear OPS-88", tag: "new", state: "Open" },
  { title: "DMARC record missing", where: "GitHub #231", tag: "new", state: "Open" },
] as const;

const NEXT_SCAN = "64%";

export function WorkflowPlate(): ReactNode {
  return (
    <Plate tone="lime" light={LIGHT_BOTTOM_LEFT} beams={6} seed={8} label="Alerts, tickets and evidence, example data">
      <LitCard icon={BellRing} title="#security" meta="Slack" shift={SHIFT_L}>
        <p className="w-lit__title">New critical on staging.acme-dental.com</p>
        <p className="w-lit__kicker mt-1">Docker API open to the internet</p>
      </LitCard>
      <LitCard icon={TicketCheck} title="Ticket sync" meta="3 sent" shift={-SHIFT_S}>
        {TICKETS.map((ticket) => (
          <div key={ticket.title} className="w-lit__row">
            <span className="w-lit__title !text-[13px]">{ticket.title}</span>
            <span className="flex items-center gap-2">
              <span className="w-caption">{ticket.where}</span>
              <LitTag tone={ticket.tag}>{ticket.state}</LitTag>
            </span>
          </div>
        ))}
        <div className="mt-3">
          <div className="flex justify-between">
            <span className="w-lit__kicker">Next scan</span>
            <span className="w-lit__kicker">Mon 02:00 UTC</span>
          </div>
          <div className="w-lit__bar mt-2">
            <span style={{ width: NEXT_SCAN }} />
          </div>
        </div>
      </LitCard>
      <LitCard icon={FileArchive} title="evidence-2026-q4.zip" meta="2.4 MB" shift={SHIFT_M}>
        <p className="w-lit__kicker">SHA-256 9f2c…e41a</p>
        <p className="w-lit__kicker mt-1">412 scans, 38 fixes, 9 files</p>
      </LitCard>
    </Plate>
  );
}

const FILES = [
  { icon: FileText, name: "invoice-0423.pdf", why: "YARA: PDF with hidden JavaScript", tag: "critical", verdict: "Malicious", shift: -SHIFT_M },
  { icon: FileSpreadsheet, name: "payroll-march.xlsm", why: "Macro runs when opened", tag: "medium", verdict: "Risky", shift: SHIFT_M },
  { icon: ImageIcon, name: "logo-final.png", why: "ClamAV and 4,812 rules: no hits", tag: "ok", verdict: "Clean", shift: -SHIFT_S },
] as const;

export function FilesPlate(): ReactNode {
  return (
    <Plate tone="ink" light={LIGHT_MIDDLE} beams={11} seed={13} label="Three scanned files and their results, example data">
      {FILES.map((file) => (
        <LitCard key={file.name} icon={file.icon} title={file.name} shift={file.shift}>
          <div className="w-lit__row">
            <span>{file.why}</span>
            <LitTag tone={file.tag}>{file.verdict}</LitTag>
          </div>
        </LitCard>
      ))}
      <p className="w-lit__kicker mt-6 flex items-center justify-center gap-2 !text-[var(--w-lime)]">
        <Archive size={13} aria-hidden="true" />
        Files deleted after each scan
      </p>
    </Plate>
  );
}
