import { NextResponse } from "next/server";
import { authAgent, saveReport } from "@/lib/agent-server";

/** The agent's report: every device it found and their open ports. */
export async function POST(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const agent = await authAgent(request);
  return agent instanceof NextResponse ? agent : saveReport(agent, (await params).id, request);
}
