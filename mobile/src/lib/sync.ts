// Keeps the same scans on a person's iPhones through a folder in their own iCloud. No React Native here, so tests can run it.
//
// The folder holds one small file per scan, "<id>~<changed at>.json", or ".gone" once it's deleted, and the page pictures.
// Names say everything a phone needs to compare, and a file never changes after it's written, so two phones can't overwrite each other.
import { FILTERS, KINDS, type Page, type Scan } from "./types";
import { mergeScans, sameScan } from "./versions";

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

interface CloudFile {
  readonly name: string;
  readonly id: string;
  readonly changedAt: number;
  readonly gone: boolean;
}

export const VERSION = 3;
const ID = /^[\w-]+$/;
const PICTURE = /^[\w-]+\.jpg$/;

/** Always later than the last change, even when this phone's clock runs behind. */
export const nextChange = (last: number, now: number): number => Math.max(now, last + 1);

/** Every picture a scan needs, with those of its deleted pages. Two versions of a page can share one. */
export const picturesOf = ({ pages, deletedPages }: Pick<Scan, "pages" | "deletedPages">): readonly string[] => [...new Set([...pages, ...deletedPages].flatMap(({ source, picture, original }) => (original ? [source, picture, original] : [source, picture])))];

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
  (value.original === null || (typeof value.original === "string" && PICTURE.test(value.original))) &&
  [value.width, value.height].every((size) => typeof size === "number" && size > 0) &&
  FILTERS.some((filter) => filter === value.filter) &&
  [value.marks, value.items, value.words, value.codes, value.was].every(Array.isArray) &&
  [value.changedAt, value.wordsAt].every((at) => typeof at === "number");

/** Checks a scan that was saved elsewhere. Picture names must stay inside the scans folder. */
export const isScan = (scan: unknown): boolean =>
  isRecord(scan) && typeof scan.id === "string" && ID.test(scan.id) && typeof scan.changedAt === "number" && typeof scan.title === "string" && typeof scan.createdAt === "number" && KINDS.some((kind) => kind === scan.kind) && isRecord(scan.stamps) && (scan.folder === null || typeof scan.folder === "string") && [scan.codes, scan.gonePages].every(Array.isArray) && [scan.pages, scan.deletedPages].every((pages) => Array.isArray(pages) && pages.every(isPage));

function scanFrom(text: string, { id, changedAt }: CloudFile): Scan {
  const data: unknown = JSON.parse(text);
  // A newer app may have written it.
  const scan = isRecord(data) && data.version === VERSION ? data.scan : null;
  if (!isScan(scan) || !isRecord(scan) || scan.id !== id || scan.changedAt !== changedAt) throw new Error("This scan can't be read here.");
  return scan as unknown as Scan; // checked just above
}

/** Brings this phone and iCloud to the same scans. Edits from both sides are put together. A missing file never counts as a delete. */
export async function sync(local: Local, cloud: Cloud): Promise<SyncResult> {
  const names = new Set(await cloud.list());
  const files = new Map<string, CloudFile[]>();
  for (const file of [...names].map(fileFrom)) if (file) files.set(file.id, [...(files.get(file.id) ?? []), file]);
  const mine = new Map(local.entries().map((entry) => [entry.id, entry]));
  let [sent, received, waiting] = [0, 0, 0];

  /** Makes sure both sides have every picture. Asks for all missing ones at once, so they can all start downloading. */
  const sharePictures = async (scan: Scan): Promise<void> => {
    const pictures = picturesOf(scan);
    const results = await Promise.allSettled(pictures.filter((name) => !local.hasPicture(name) && names.has(name)).map(cloud.get));
    if (results.some(({ status }) => status === "rejected") || pictures.some((name) => !local.hasPicture(name) && !names.has(name))) throw new Error("Some pictures are still on their way.");
    for (const name of pictures) if (!names.has(name)) await cloud.put(name);
  };
  const write = async (entry: Entry): Promise<void> => {
    await cloud.write(nameFor(entry), entry.scan ? JSON.stringify({ version: VERSION, scan: entry.scan }) : "");
    sent += 1;
  };
  /** Clears older versions of a scan, and the pictures only they used. */
  const clear = async (old: readonly CloudFile[], kept: string, versions: ReadonlyMap<string, Scan>, scan: Scan | null): Promise<void> => {
    const used = scan ? picturesOf(scan) : [];
    for (const file of old.filter(({ name }) => name !== kept)) {
      const version = versions.get(file.name) ?? (file.gone ? null : scanFrom(await cloud.read(file.name), file));
      await cloud.remove([...(version ? picturesOf(version).filter((name) => !used.includes(name)) : []), file.name]);
    }
  };
  const match = async (id: string): Promise<void> => {
    const entry = mine.get(id);
    const all = files.get(id) ?? [];
    const goneAt = Math.max(-1, ...all.filter(({ gone }) => gone).map(({ changedAt }) => changedAt), entry && !entry.scan ? entry.changedAt : -1);
    const live = all.filter(({ gone, changedAt }) => !gone && changedAt > goneAt);
    const here = entry?.scan && entry.changedAt > goneAt ? entry.scan : null;

    if (!here && !live.length) {
      // A scan that never reached iCloud leaves nothing to tell the other phones.
      if (!all.length) return;
      const gone: Entry = { id, changedAt: goneAt, scan: null };
      if (!names.has(nameFor(gone))) await write(gone);
      if (entry?.scan) {
        await local.forget(id, goneAt);
        received += 1;
      }
      await clear(all, nameFor(gone), new Map(), null).catch(() => undefined);
      return;
    }

    const versions = new Map<string, Scan>();
    for (const file of live) {
      if (here && file.changedAt === here.changedAt) {
        versions.set(file.name, here);
        continue;
      }
      const text = await cloud.read(file.name);
      try {
        versions.set(file.name, scanFrom(text, file));
      } catch (error) {
        // A damaged older file mustn't hold back what's on this phone.
        if (!here || file.changedAt > here.changedAt) throw error;
      }
    }
    const known = [...(here ? [here] : []), ...versions.values()];
    const merged = known.reduce(mergeScans);
    // A version that already holds every edit is used as it is. Otherwise the result is a new version, later than all of them.
    const ready = known.find((scan) => scan.changedAt === merged.changedAt && sameScan(scan, merged));
    const scan = ready ?? { ...merged, changedAt: nextChange(merged.changedAt, Date.now()) };
    const next: Entry = { id, changedAt: scan.changedAt, scan };
    await sharePictures(scan); // pictures go first, so no phone sees a scan that can't be finished
    if (!names.has(nameFor(next))) await write(next);
    if (scan !== here) {
      await local.apply(scan);
      received += 1;
    }
    // What can't be read yet is left for the next time.
    await clear(all, nameFor(next), versions, scan).catch(() => undefined);
  };

  for (const id of new Set([...mine.keys(), ...files.keys()])) {
    try {
      await match(id);
    } catch {
      waiting += 1;
    }
  }
  return { sent, received, waiting };
}
