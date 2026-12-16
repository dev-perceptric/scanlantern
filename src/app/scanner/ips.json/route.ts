import { NextResponse } from "next/server";
import { ALERT_USER_AGENT, SCAN_USER_AGENT, scannerIps } from "@/lib/scanner-info";

export const dynamic = "force-dynamic";

const CACHE_SECONDS = 3600;

export function GET(): NextResponse {
  const body = {
    ipv4: scannerIps(),
    user_agents: { scans: SCAN_USER_AGENT, alerts: ALERT_USER_AGENT },
    info: "https://scanlantern.com/scanner",
  };
  return NextResponse.json(body, { headers: { "Cache-Control": `public, max-age=${CACHE_SECONDS}` } });
}
