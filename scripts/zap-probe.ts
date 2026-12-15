// Runs a ZAP scan and prints what it found. For testing the worker image by hand:
//   npx tsx scripts/zap-probe.ts scanlantern.com            passive crawl of a public site
//   npx tsx scripts/zap-probe.ts http://juice:3000/ attack  attack a practice app in a lab network
//   npx tsx scripts/zap-probe.ts http://httpbin/ api openapi http://httpbin/spec.json   API scan in a lab network
// Set PROBE_LOGIN to a JSON login (the fields of LoginInput) to scan logged in.
import { isApiKind } from "../src/lib/api";
import { checkLogin, type LoginInput, type LoginSetup } from "../src/lib/login";
import { normalizeHost } from "../src/lib/net";
import type { FindingInput } from "../src/lib/findings";
import { runZap, scanZap } from "../worker/tools";

const ARGS_START = 2; // skip "node" and the script path
const MS_PER_SECOND = 1000;
const MAX_LINE = 200;
const [input = "", modeArg = "zap", kind = "openapi", definitionUrl = ""] = process.argv.slice(ARGS_START);
const MODES = { zap: "zap", attack: "attack", api: "api" } as const;
const mode = modeArg === "attack" || modeArg === "api" ? MODES[modeArg] : MODES.zap;

function probeLogin(): LoginSetup | undefined {
  if (!process.env.PROBE_LOGIN || !input.startsWith("http")) return undefined;
  const typed = JSON.parse(process.env.PROBE_LOGIN) as LoginInput; // typed by hand for a test run
  const checked = checkLogin(typed, new URL(input).hostname, undefined);
  if (!checked.ok) throw new Error(checked.error);
  return checked.login;
}

async function scan(): Promise<readonly FindingInput[] | "skip"> {
  const login = probeLogin();
  if (mode === "api" && isApiKind(kind)) return runZap(input, mode, { kind, definitionUrl: definitionUrl || null, definitionFile: null, baseUrl: input }, login);
  if (input.startsWith("http")) return runZap(input, mode, undefined, login);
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
