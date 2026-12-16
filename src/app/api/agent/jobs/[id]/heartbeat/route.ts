import { NextResponse } from "next/server";
import { authAgent, heartbeat } from "@/lib/agent-server";

/** Sent every minute while the agent scans. A 404 tells the agent to stop: the scan was closed. */
export async function POST(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const agent = await authAgent(request);
  return agent instanceof NextResponse ? agent : heartbeat(agent, (await params).id);
}
