import { NextResponse } from "next/server";
import { authAgent, hello } from "@/lib/agent-server";

/** The agent says hello when it starts: its version, host name and operating system. */
export async function POST(request: Request): Promise<NextResponse> {
  const agent = await authAgent(request);
  return agent instanceof NextResponse ? agent : hello(agent, request);
}
