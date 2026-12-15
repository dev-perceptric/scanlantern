// Runs one OpenVAS scan from the command line, for testing: tsx scripts/openvas-probe.ts <ip> [T:22,443]
// "tsx scripts/openvas-probe.ts status" only says whether OpenVAS is ready.
import { openvasNotReady, scanOpenvas } from "../worker/gvm";
import { SEVERITY_RANK } from "../src/lib/findings";

const MS_PER_SECOND = 1000;
/** Skips "node" and the script path. */
const ARGS_START = 2;
const [ip = "", ports] = process.argv.slice(ARGS_START);

async function scan(): Promise<void> {
  const started = Date.now();
  const result = await scanOpenvas(`probe-${started}`, ip, ports);
  if ("skip" in result) {
    console.log(`skipped: ${result.skip}`);
    return;
  }
  console.log(`${result.length} findings in ${Math.round((Date.now() - started) / MS_PER_SECOND)}s`);
  [...result]
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity])
    .forEach((finding) => console.log(`${finding.severity.padEnd("critical".length)} ${finding.fingerprint}  ${finding.title}  refs=${finding.refs.length}`));
}

async function main(): Promise<void> {
  try {
    if (!ip) throw new Error("usage: openvas-probe.ts <ip|status> [port range]");
    if (ip === "status") console.log((await openvasNotReady()) ?? "ready");
    else await scan();
    process.exit(0);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

void main();
