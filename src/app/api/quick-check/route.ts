import { NextResponse } from "next/server";
import { z } from "zod";
import { HostError, normalizeHost, rootDomain, resolvePublic } from "@/lib/net";
import { checkTls } from "@/lib/checks/tls";
import { checkHeaders } from "@/lib/checks/headers";
import { checkEmail } from "@/lib/checks/email";
import { clientIp, rateLimit } from "@/lib/auth";
import { SEVERITY_RANK } from "@/lib/findings";
import { gradeFor } from "@/lib/grade";

const CHECKS_PER_WINDOW = 6;
const WINDOW_SECONDS = 600;
const HTTP_BAD_REQUEST = 400;
const HTTP_TOO_MANY = 429;
const MAX_DOMAIN_LENGTH = 300;

const Body = z.object({ domain: z.string().max(MAX_DOMAIN_LENGTH) });

export interface QuickCheckResult {
  readonly host: string;
  readonly grade: ReturnType<typeof gradeFor>;
  readonly tls: { readonly ok: boolean; readonly issuer?: string; readonly daysLeft?: number; readonly protocol?: string };
  readonly findings: readonly { readonly severity: string; readonly title: string; readonly summary: string }[];
}

/** The free check on the home page. Passive only (a TLS handshake, two page loads, DNS lookups), so it's safe on any domain. */
export async function POST(request: Request): Promise<NextResponse> {
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Enter a domain name." }, { status: HTTP_BAD_REQUEST });
  if (!(await rateLimit(`quick:${await clientIp()}`, CHECKS_PER_WINDOW, WINDOW_SECONDS)))
    return NextResponse.json({ error: "You've run a lot of checks. Try again in 10 minutes, or sign up for full scans." }, { status: HTTP_TOO_MANY });
  try {
    const host = normalizeHost(parsed.data.domain);
    await resolvePublic(host);
    const [tls, web, email] = await Promise.all([checkTls(host), checkHeaders(host), checkEmail(rootDomain(host))]);
    const findings = [...tls.findings, ...web.findings, ...email.findings].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
    const result: QuickCheckResult = {
      host,
      grade: gradeFor(findings.map((finding) => finding.severity)),
      tls: { ok: tls.ok, issuer: tls.issuer, daysLeft: tls.daysLeft, protocol: tls.protocol },
      findings: findings.map(({ severity, title, summary }) => ({ severity, title, summary })),
    };
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof HostError ? error.message : "We couldn't check that domain. Make sure it's spelled right and online.";
    return NextResponse.json({ error: message }, { status: HTTP_BAD_REQUEST });
  }
}
