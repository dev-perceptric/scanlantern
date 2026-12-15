// Runs the ZAP website crawl on one host and prints what it found. For testing the worker image by hand:
//   npx tsx scripts/zap-probe.ts scanlantern.com
import { normalizeHost } from "../src/lib/net";
import { scanZap } from "../worker/tools";

const ARGS_START = 2; // skip "node" and the script path
const MS_PER_SECOND = 1000;
const [input = ""] = process.argv.slice(ARGS_START);

async function main(): Promise<void> {
  const host = normalizeHost(input);
  const started = Date.now();
  const result = await scanZap(host);
  const seconds = Math.round((Date.now() - started) / MS_PER_SECOND);
  if (result === "skip") {
    console.log(`No website answered on ${host} (${seconds}s)`);
    return;
  }
  result.forEach((finding) => console.log(`${finding.severity.padEnd("critical".length)} ${finding.title} | ${finding.evidence.split("\n").join(" | ")}`));
  console.log(`${result.length} findings in ${seconds}s`);
}

await main();
