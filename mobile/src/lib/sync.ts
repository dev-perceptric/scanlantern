// Keeps the same scans on a person's iPhones through a folder in their own iCloud. No React Native here, so tests can run it.
//
// The folder holds one small file per scan, "<id>~<changed at>.json", or ".gone" once it's deleted, and the page pictures.
// Names say everything a phone needs to compare, and a file never changes after it's written, so two phones can't overwrite each other.
import { FILTERS, KINDS, type Page, type Scan } from "./types";

export interface Cloud {
  readonly list: () => Promise<readonly string[]>;
  readonly read: (name: string) => Promise<string>;
  readonly write: (name: string, text: string) => Promise<void>;
  /** Copies a picture from this phone. */
  readonly put: (name: string) => Promise<void>;
  /** Copies a picture to this phone. Throws while it's still on its way. */
  readonly get: (name: string) => Promise<void>;
  readonly remove: (names: readonly string[]) => Promise<void>;
}

/** A scan on this phone, or null where one was deleted. */
export interface Entry {
  readonly id: string;
  readonly changedAt: number;
  readonly scan: Scan | null;
}

export interface Local {
  readonly entries: () => readonly Entry[];
  readonly hasPicture: (name: string) => boolean;
  readonly apply: (scan: Scan) => Promise<void>;
  readonly forget: (id: string, changedAt: number) => Promise<void>;
}

export interface SyncResult {
  readonly sent: number;
  readonly received: number;
  /** Scans that need another try, mostly because iCloud hasn't delivered them yet. */
  readonly waiting: number;
}

/** The version of a scan that both sides have after a step. */
interface Kept {
  readonly name: string;
  readonly pictures: readonly string[];
}

interface CloudFile {
  readonly name: string;
  readonly id: string;
  readonly changedAt: number;
  readonly gone: boolean;
}

const VERSION = 1;
const PICTURE = /^[\w-]+\.jpg$/;

/** Always later than the last change, even when this phone's clock runs behind. */
export const nextChange = (last: number, now: number): number => Math.max(now, last + 1);

export const picturesOf = ({ pages }: Pick<Scan, "pages">): readonly string[] => pages.flatMap((page) => [page.source, page.picture]);

const nameFor = ({ id, changedAt, scan }: Entry): string => `${id}~${changedAt}.${scan ? "json" : "gone"}`;

function fileFrom(name: string): CloudFile | null {
  const parts = /^([\w-]+)~(\d+)\.(json|gone)$/.exec(name);
  return parts && { name, id: parts[1], changedAt: Number(parts[2]), gone: parts[3] === "gone" };
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === "object" && value !== null;

const isPage = (value: unknown): value is Page =>
  isRecord(value) &&
  typeof value.id === "string" &&
  [value.source, value.picture].every((name) => typeof name === "string" && PICTURE.test(name)) &&
  [value.width, value.height].every((size) => typeof size === "number" && size > 0) &&
  FILTERS.some((filter) => filter === value.filter) &&
  Array.isArray(value.marks) &&
  Array.isArray(value.words);

/** Checks what came from iCloud. A newer app may have written it, and picture names must stay inside the scans folder. */
function scanFrom(text: string, { id, changedAt }: CloudFile): Scan {
  const data: unknown = JSON.parse(text);
  const scan = isRecord(data) && data.version === VERSION ? data.scan : null;
  const good = isRecord(scan) && scan.id === id && scan.changedAt === changedAt && typeof scan.title === "string" && typeof scan.createdAt === "number" && KINDS.some((kind) => kind === scan.kind) && Array.isArray(scan.codes) && Array.isArray(scan.pages) && scan.pages.every(isPage);
  if (!good) throw new Error("This scan can't be read here.");
  return scan as unknown as Scan; // checked just above
}

/** Brings this phone and iCloud to the same scans. The newest change to a scan wins. A missing file never counts as a delete. */
export async function sync(local: Local, cloud: Cloud): Promise<SyncResult> {
  const names = new Set(await cloud.list());
  const files = [...names].map(fileFrom).filter((file) => file !== null);
  const newest = new Map<string, CloudFile>();
  for (const file of files) {
    const other = newest.get(file.id);
    if (!other || file.changedAt > other.changedAt || (file.changedAt === other.changedAt && file.gone)) newest.set(file.id, file);
  }
  const mine = new Map(local.entries().map((entry) => [entry.id, entry]));
  let [sent, received, waiting] = [0, 0, 0];

  const keep = (entry: Entry): Kept => ({ name: nameFor(entry), pictures: entry.scan ? picturesOf(entry.scan) : [] });
  const putMissing = async (scan: Scan): Promise<void> => {
    for (const name of picturesOf(scan)) if (!names.has(name) && local.hasPicture(name)) await cloud.put(name);
  };
  const send = async (entry: Entry): Promise<Kept> => {
    // Pictures go first, so another phone never sees a scan that can't be finished.
    if (entry.scan) await putMissing(entry.scan);
    await cloud.write(nameFor(entry), entry.scan ? JSON.stringify({ version: VERSION, scan: entry.scan }) : "");
    sent += 1;
    return keep(entry);
  };
  const receive = async (file: CloudFile, known: boolean): Promise<Kept> => {
    if (file.gone) {
      if (known) {
        await local.forget(file.id, file.changedAt);
        received += 1;
      }
      return { name: file.name, pictures: [] };
    }
    const scan = scanFrom(await cloud.read(file.name), file);
    // Asks for every picture at once, so they can all start downloading.
    const results = await Promise.allSettled(picturesOf(scan).filter((name) => !local.hasPicture(name)).map(cloud.get));
    if (results.some(({ status }) => status === "rejected")) throw new Error("Some pictures are still on their way.");
    await local.apply(scan);
    received += 1;
    return keep({ ...file, scan });
  };
  const match = async (id: string): Promise<Kept | null> => {
    const entry = mine.get(id);
    const file = newest.get(id);
    if (file && (!entry || file.changedAt > entry.changedAt)) return receive(file, entry !== undefined);
    // A scan that never reached iCloud leaves nothing to tell the other phones.
    if (!entry || (!file && !entry.scan)) return null;
    if (!file || entry.changedAt > file.changedAt) return send(entry);
    if (entry.scan) await putMissing(entry.scan);
    return keep(entry);
  };
  /** Clears older versions of a scan, and the pictures only they used. What can't be read yet is left for the next time. */
  const clear = async (id: string, kept: Kept): Promise<void> => {
    for (const old of files.filter((file) => file.id === id && file.name !== kept.name)) {
      const unused = old.gone ? [] : picturesOf(scanFrom(await cloud.read(old.name), old)).filter((name) => !kept.pictures.includes(name));
      await cloud.remove([...unused, old.name]);
    }
  };

  for (const id of new Set([...mine.keys(), ...newest.keys()])) {
    try {
      const kept = await match(id);
      if (kept) await clear(id, kept).catch(() => undefined);
    } catch {
      waiting += 1;
    }
  }
  return { sent, received, waiting };
}
