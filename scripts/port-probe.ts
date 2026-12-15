// Runs the port scan on one public IP and prints what it found. For testing the worker image by hand:
//   npx tsx scripts/port-probe.ts 45.33.32.156 full
import { isPublicIp } from "../src/lib/net";
import type { PortDepth } from "../src/lib/plans";
import { scanPorts } from "../worker/tools";

const ARGS_START = 2; // skip "node" and the script path
const MS_PER_SECOND = 1000;
const [ip = "", depthArg = "top"] = process.argv.slice(ARGS_START);
const depth: PortDepth = depthArg === "full" ? "full" : "top";

async function main(): Promise<void> {
  if (!isPublicIp(ip)) throw new Error("Give a public IP address.");
  const started = Date.now();
  const findings = await scanPorts(ip, depth);
  const seconds = Math.round((Date.now() - started) / MS_PER_SECOND);
  findings.forEach((finding) => console.log(`${finding.severity.padEnd("critical".length)} ${finding.title} | ${finding.evidence}`));
  console.log(`${findings.length} findings in ${seconds}s (${depth})`);
}

await main();
