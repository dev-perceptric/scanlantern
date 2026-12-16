import { requireWorkspace } from "@/lib/auth";
import { csvFile } from "@/lib/csv";
import { SEVERITY_LABEL, STATUS_LABEL, isSeverity, isStatus } from "@/lib/findings";
import { listFindings, looksLikeId, type FindingSort } from "@/lib/queries";

const MAX_IDS = 500;
const SORTS: readonly FindingSort[] = ["severity", "epss", "cvss"];
const isSort = (value: string): value is FindingSort => SORTS.some((sort) => sort === value);

const HEADER = ["Severity", "Title", "Host", "Status", "CVSS", "CVSS vector", "EPSS", "EPSS percentile", "Known exploited (CISA)", "CVEs", "Tags", "Scanner", "First seen", "Last seen", "Summary", "Fix", "Link"] as const;

/** Findings as CSV, with the same filters as the list. "id" picks single rows. */
export async function GET(request: Request): Promise<Response> {
  const { workspace } = await requireWorkspace();
  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "";
  const severity = url.searchParams.get("severity") ?? "";
  const target = url.searchParams.get("target") ?? "";
  const tag = url.searchParams.get("tag") ?? "";
  const sort = url.searchParams.get("sort") ?? "";
  const ids = url.searchParams.getAll("id").filter(looksLikeId).slice(0, MAX_IDS);
  const findings = await listFindings(workspace.id, {
    status: !ids.length && isStatus(status) ? status : undefined,
    severity: isSeverity(severity) ? severity : undefined,
    targetId: looksLikeId(target) ? target : undefined,
    tag: tag || undefined,
    ids: ids.length ? ids : undefined,
    sort: isSort(sort) ? sort : "severity",
  });
  const origin = url.origin;
  const rows = findings.map((finding) => [
    SEVERITY_LABEL[finding.severity],
    finding.title,
    finding.host,
    STATUS_LABEL[finding.status],
    finding.cvssScore,
    finding.cvssVector,
    finding.epss,
    finding.epssPercentile,
    finding.kev ? "yes" : "",
    finding.cves.join(" "),
    finding.tags.join("; "),
    finding.scanner,
    finding.firstSeenAt.toISOString(),
    finding.lastSeenAt.toISOString(),
    finding.summary,
    finding.fix.steps.join(" "),
    `${origin}/app/findings/${finding.id}`,
  ]);
  const day = new Date().toISOString().slice(0, "yyyy-mm-dd".length);
  return new Response(csvFile([HEADER, ...rows]), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="scanlantern-findings-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}
