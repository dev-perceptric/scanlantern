// Talks to Greenbone's gvmd over its socket (GMP) to run one OpenVAS scan and read the results.
import { createConnection } from "node:net";
import { access } from "node:fs/promises";
import type { FindingInput } from "../src/lib/findings";
import {
  ACTIVE_STATUSES, FINAL_STATUSES, GVM_IDS, GVM_PREFIX, authenticate, configReady, createPortList, createTarget, createTask, deletePortList, deleteTarget,
  deleteTask, getConfig, getOurPortLists, getOurTargets, getOurTasks, getResults, getTask, listed, openvasFindings, parseResults, readAnswer, reportIdOf,
  startTask, stopTask, taskState,
} from "../src/lib/openvas";

const SOCKET = process.env.GVM_SOCKET ?? "/run/gvmd/gvmd.sock";
const USERNAME = process.env.GVM_USERNAME ?? "admin";
const COMMAND_TIMEOUT_MS = 300_000;
const POLL_MS = 30_000;
const DEFAULT_SCAN_MINUTES = 90;
/** A test run can shorten the cap. Unset in production. */
const SCAN_MINUTES = Number(process.env.OPENVAS_MINUTES) || DEFAULT_SCAN_MINUTES;
const STOP_WAIT_MS = 180_000;
const MINUTE_MS = 60_000;
const MAX_ANSWER_BYTES = 50_000_000;

/** Why the scan didn't run, shown on the scan page. */
export interface OpenvasSkip {
  readonly skip: string;
}

type Send = (command: string) => Promise<string>;

/** True when an answer holds its whole top-level element: "<x_response .../>" or "<x_response ...>...</x_response>". */
function complete(buffer: string): boolean {
  const trimmed = buffer.trim();
  const firstClose = trimmed.indexOf(">");
  if (!trimmed.startsWith("<") || firstClose < 0) return false;
  const name = trimmed.slice(1, firstClose).replace("/", " ").split(" ")[0];
  const selfClosed = trimmed[firstClose - 1] === "/" && firstClose === trimmed.length - 1;
  return Boolean(name) && (selfClosed || trimmed.endsWith(`</${name}>`));
}

/** Opens a GMP session, logs in, runs the work, and closes the socket. */
async function withGmp<T>(work: (send: Send) => Promise<T>): Promise<T> {
  const password = process.env.GVM_PASSWORD ?? "";
  const socket = createConnection(SOCKET);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("error", reject);
  });
  const state = { buffer: "", waiting: undefined as ((answer: string) => void) | undefined, failed: undefined as Error | undefined }; // filled in by send
  socket.setEncoding("utf8");
  socket.on("data", (chunk: string) => {
    state.buffer += chunk;
    if (state.buffer.length > MAX_ANSWER_BYTES) socket.destroy(new Error("gvmd sent too much data"));
    if (state.waiting && complete(state.buffer)) {
      const answer = state.buffer;
      state.buffer = "";
      state.waiting(answer);
    }
  });
  socket.on("error", (error) => {
    state.failed = error;
  });
  const send: Send = (command) =>
    new Promise((resolve, reject) => {
      if (state.failed) return reject(state.failed);
      const timer = setTimeout(() => reject(new Error("gvmd took too long to answer")), COMMAND_TIMEOUT_MS);
      const onClose = (): void => reject(state.failed ?? new Error("gvmd closed the connection"));
      socket.once("close", onClose);
      state.waiting = (answer) => {
        clearTimeout(timer);
        socket.off("close", onClose);
        state.waiting = undefined;
        resolve(answer);
      };
      socket.write(command);
    });
  try {
    const login = readAnswer(await send(authenticate(USERNAME, password)));
    if (!login.ok) throw new Error(`gvmd login failed: ${login.statusText}`);
    return await work(send);
  } finally {
    socket.destroy();
  }
}

/** Sends a command that must work, and returns the id of what it made. */
async function must(send: Send, command: string, what: string): Promise<string> {
  const answer = readAnswer(await send(command));
  if (!answer.ok) throw new Error(`${what} failed: ${answer.statusText}`);
  return answer.id;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function socketThere(): Promise<boolean> {
  try {
    await access(SOCKET);
    return true;
  } catch {
    return false;
  }
}

interface Made {
  readonly portListId?: string;
  readonly targetId?: string;
  readonly taskId?: string;
}

/** Waits for a task to end. Past the deadline it asks OpenVAS to stop, keeping whatever it found so far. */
async function waitForTask(taskId: string, deadline: number, stopAsked: boolean): Promise<string> {
  const { status } = await withGmp(async (send) => taskState(await send(getTask(taskId))));
  if (FINAL_STATUSES.has(status)) return status;
  if (!stopAsked && Date.now() > deadline) {
    await withGmp(async (send) => send(stopTask(taskId)));
    return waitForTask(taskId, Date.now() + STOP_WAIT_MS, true);
  }
  if (stopAsked && Date.now() > deadline) throw new Error("OpenVAS didn't stop in time");
  await sleep(POLL_MS);
  return waitForTask(taskId, deadline, stopAsked);
}

/** Removes what this scan made in gvmd. The task goes first: it holds the target, which holds the port list. */
async function cleanUp(made: Made): Promise<void> {
  await withGmp(async (send) => {
    if (made.taskId) await send(deleteTask(made.taskId));
    if (made.targetId) await send(deleteTarget(made.targetId));
    if (made.portListId) await send(deletePortList(made.portListId));
  }).catch(() => undefined);
}

/** Why OpenVAS can't scan right now, or undefined when it can. */
export async function openvasNotReady(): Promise<string | undefined> {
  if (!process.env.GVM_PASSWORD || !(await socketThere())) return "The OpenVAS scanner isn't running yet";
  const ready = await withGmp(async (send) => configReady(await send(getConfig())));
  return ready ? undefined : "OpenVAS is still loading its tests. Try again in an hour";
}

/**
 * Runs OpenVAS's Full and fast scan on one address.
 * `ports` is a GMP port range like "T:22,443", or undefined for every IANA-assigned TCP port.
 */
export async function scanOpenvas(scanId: string, ip: string, ports: string | undefined): Promise<readonly FindingInput[] | OpenvasSkip> {
  const notReady = await openvasNotReady();
  if (notReady) return { skip: notReady };
  const name = `${GVM_PREFIX}${scanId}`;
  const made: { -readonly [key in keyof Made]: Made[key] } = {};
  try {
    const reportId = await withGmp(async (send) => {
      made.portListId = ports ? await must(send, createPortList(name, ports), "Making the port list") : undefined;
      made.targetId = await must(send, createTarget(name, ip, made.portListId ?? GVM_IDS.allIanaTcp), "Making the target");
      made.taskId = await must(send, createTask(name, made.targetId), "Making the task");
      const started = await send(startTask(made.taskId));
      if (!readAnswer(started).ok) throw new Error(`Starting the scan failed: ${readAnswer(started).statusText}`);
      return reportIdOf(started);
    });
    const status = await waitForTask(made.taskId ?? "", Date.now() + SCAN_MINUTES * MINUTE_MS, false);
    if (status === "Interrupted") throw new Error("OpenVAS stopped the scan partway");
    const results = await withGmp(async (send) => parseResults(await send(getResults(reportId))));
    return openvasFindings(results);
  } finally {
    await cleanUp(made);
  }
}

/** Clears tasks, targets and port lists left by a worker that stopped mid-scan. Runs once when the worker starts. */
export async function clearOpenvasLeftovers(): Promise<number> {
  if (!process.env.GVM_PASSWORD || !(await socketThere())) return 0;
  return withGmp(async (send) => {
    const tasks = listed(await send(getOurTasks()), "task");
    await Promise.all(tasks.filter((task) => ACTIVE_STATUSES.has(task.status)).map(async (task) => send(stopTask(task.id))));
    const idle = tasks.filter((task) => !ACTIVE_STATUSES.has(task.status));
    await idle.reduce<Promise<unknown>>(async (previous, task) => (await previous, send(deleteTask(task.id))), Promise.resolve());
    const targets = listed(await send(getOurTargets()), "target");
    await targets.reduce<Promise<unknown>>(async (previous, target) => (await previous, send(deleteTarget(target.id))), Promise.resolve());
    const lists = listed(await send(getOurPortLists()), "port_list");
    await lists.reduce<Promise<unknown>>(async (previous, list) => (await previous, send(deletePortList(list.id))), Promise.resolve());
    return idle.length;
  });
}

/** The NVT feed's version, like "202412180705" (year, month, day, hour, minute), or null when OpenVAS can't be reached. */
export async function openvasFeedVersion(): Promise<string | null> {
  if (!process.env.GVM_PASSWORD || !(await socketThere())) return null;
  const answer = await withGmp((send) => send("<get_feeds/>")).catch(() => "");
  // The NVT feed's version: matches "<type>NVT</type><name>x</name><version>202412180705</version>", rejects "<type>SCAP</type><version>1</version>".
  // Try it: https://regex101.com/?regex=%3Ctype%3ENVT%3C%2Ftype%3E%5B%5Cs%5CS%5D*%3F%3Cversion%3E(%5Cd%2B)%3C%2Fversion%3E
  const match = /<type>NVT<\/type>[\s\S]*?<version>(\d+)<\/version>/.exec(answer);
  return match ? match[1] : null;
}
