import { NextResponse } from "next/server";
import { authAgent, nextJob } from "@/lib/agent-server";

/** The agent asks for work every 30 seconds. Answers with a job, or 204 when there's nothing to do. */
export async function POST(request: Request): Promise<NextResponse> {
  const agent = await authAgent(request);
  return agent instanceof NextResponse ? agent : nextJob(agent);
}
