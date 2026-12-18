// What a ticket says: one content shape, written as Markdown (Linear, GitHub) or Atlassian Document Format (Jira).
import { SEVERITY_LABEL, type Severity } from "./findings";

export interface TicketContent {
  readonly title: string;
  readonly severity: Severity;
  readonly host: string;
  readonly summary: string;
  readonly steps: readonly string[];
  readonly cves: readonly string[];
  /** Only when the link allows it. Evidence can hold secrets a scan saw. */
  readonly evidence: string | null;
  readonly link: string;
}

const MAX_TITLE = 240;
const MAX_EVIDENCE = 3000;
const MAX_SUMMARY = 4000;
const MAX_STEPS = 20;
const MAX_STEP = 500;

/** "[High] Telnet is open on example.com", cut to fit every tracker's title limit. */
export const ticketTitle = (content: Pick<TicketContent, "title" | "severity" | "host">): string =>
  `[${SEVERITY_LABEL[content.severity]}] ${content.title} on ${content.host}`.slice(0, MAX_TITLE);

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}…` : text);
const steps = (content: TicketContent): readonly string[] => content.steps.slice(0, MAX_STEPS).map((step) => clip(step, MAX_STEP));

// Matches runs of three or more backticks, like "```", which would end a Markdown code block early; leaves "``" alone.
// https://regex101.com/?flavor=javascript&regex=%60%7B3%2C%7D&testString=%60%60%60%0A%60%60
const FENCE = /`{3,}/g;

export function ticketMarkdown(content: TicketContent): string {
  const lines = [
    `**Severity:** ${SEVERITY_LABEL[content.severity]}  `,
    `**Host:** \`${content.host}\``,
    ...(content.cves.length ? [`**CVEs:** ${content.cves.join(", ")}`] : []),
    "",
    "### What we found",
    clip(content.summary, MAX_SUMMARY),
    ...(content.steps.length ? ["", "### How to fix it", ...steps(content).map((step, index) => `${index + 1}. ${step}`)] : []),
    ...(content.evidence ? ["", "### Evidence", "```", clip(content.evidence, MAX_EVIDENCE).replace(FENCE, "``"), "```"] : []),
    "",
    `[Open in ScanLantern](${content.link}). This ticket closes itself when a scan shows the problem is gone.`,
  ];
  return lines.join("\n");
}

// ---------- Atlassian Document Format ----------

type AdfNode = Readonly<Record<string, unknown>>;

const text = (value: string, marks: readonly AdfNode[] = []): AdfNode => (marks.length ? { type: "text", text: value, marks } : { type: "text", text: value });
const paragraph = (...content: readonly AdfNode[]): AdfNode => ({ type: "paragraph", content });
const HEADING_LEVEL = 3;
const heading = (value: string): AdfNode => ({ type: "heading", attrs: { level: HEADING_LEVEL }, content: [text(value)] });
const strong = (value: string): AdfNode => text(value, [{ type: "strong" }]);
const code = (value: string): AdfNode => text(value, [{ type: "code" }]);

/** A Jira document: { type: "doc", version: 1, content }. */
export const adfDoc = (content: readonly AdfNode[]): AdfNode => ({ type: "doc", version: 1, content });

/** Plain text as a Jira document, one paragraph per line block. Empty lines are dropped: ADF has no empty text nodes. */
export const adfText = (value: string): AdfNode => adfDoc(value.split("\n\n").filter((block) => block.trim()).map((block) => paragraph(text(block))));

export function ticketAdf(content: TicketContent): AdfNode {
  const facts = [
    paragraph(strong("Severity: "), text(SEVERITY_LABEL[content.severity])),
    paragraph(strong("Host: "), code(content.host)),
    ...(content.cves.length ? [paragraph(strong("CVEs: "), text(content.cves.join(", ")))] : []),
  ];
  const fix = content.steps.length
    ? [heading("How to fix it"), { type: "orderedList", content: steps(content).map((step) => ({ type: "listItem", content: [paragraph(text(step))] })) }]
    : [];
  const evidence = content.evidence ? [heading("Evidence"), { type: "codeBlock", content: [text(clip(content.evidence, MAX_EVIDENCE))] }] : [];
  const link = paragraph(
    text("Open in ScanLantern", [{ type: "link", attrs: { href: content.link } }]),
    text(". This ticket closes itself when a scan shows the problem is gone."),
  );
  return adfDoc([...facts, heading("What we found"), paragraph(text(clip(content.summary, MAX_SUMMARY) || "No details.")), ...fix, ...evidence, link]);
}
