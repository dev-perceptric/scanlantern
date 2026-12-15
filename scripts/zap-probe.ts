// Runs a ZAP scan and prints what it found. For testing the worker image by hand:
//   npx tsx scripts/zap-probe.ts scanlantern.com            passive crawl of a public site
//   npx tsx scripts/zap-probe.ts http://juice:3000/ attack  attack a practice app in a lab network
import { normalizeHost } from "../src/lib/net";
import type { FindingInput } from "../src/lib/findings";
import { runZap, scanZap } from "../worker/tools";

const ARGS_START = 2; // skip "node" and the script path
const MS_PER_SECOND = 1000;
const MAX_LINE = 200;
const [input = "", modeArg = "zap"] = process.argv.slice(ARGS_START);
const mode = modeArg === "attack" ? "attack" : "zap";

async function scan(): Promise<readonly FindingInput[] | "skip"> {
  if (input.startsWith("http")) return runZap(input, mode);
  return scanZap(normalizeHost(input), mode);
}

async function main(): Promise<void> {
  const started = Date.now();
  const result = await scan();
  const seconds = Math.round((Date.now() - started) / MS_PER_SECOND);
  if (result === "skip") {
    console.log(`No website answered on ${input} (${seconds}s)`);
    return;
  }
  result.forEach((finding) => console.log(`${finding.severity.padEnd("critical".length)} ${finding.title} | ${finding.evidence.split("\n").join(" | ").slice(0, MAX_LINE)}`));
  console.log(`${result.length} findings in ${seconds}s (${mode})`);
}

await main();
