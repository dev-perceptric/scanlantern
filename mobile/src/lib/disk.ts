// The phone side of a scan: files in the app's own folder, and a list in SQLite. disk.web.ts stands in for it in a browser preview.
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import * as SQLite from "expo-sqlite";
import { scanKit, type ReadResult, type RenderRequest } from "../../modules/scan-kit";
import type { Cloud, Entry } from "./sync";
import type { Scan, Word } from "./types";

const folder = new Directory(Paths.document, "scans");
const outbox = new Directory(Paths.cache, "share");

export const newId = (): string => Crypto.randomUUID();

/** iOS moves the app's folder on updates, so only file names are saved, never full addresses. */
export const fileUri = (name: string): string => new File(folder, name).uri;

const db = (() => {
  let open: SQLite.SQLiteDatabase | null = null;
  return (): SQLite.SQLiteDatabase => {
    if (open) return open;
    folder.create({ intermediates: true, idempotent: true });
    scanKit.protectFolder(folder.uri);
    open = SQLite.openDatabaseSync("scans.db", {}, decodeURIComponent(folder.uri.replace("file://", "")));
    open.execSync("pragma journal_mode = wal; create table if not exists scans (id text primary key, created_at integer not null, changed_at integer not null, data text);");
    return open;
  };
})();

export async function loadScans(): Promise<readonly Scan[]> {
  const rows = await db().getAllAsync<{ data: string }>("select data from scans where data is not null order by created_at desc");
  return rows.map(({ data }) => JSON.parse(data) as Scan); // written only by saveScan
}

export async function saveScan(scan: Scan): Promise<void> {
  await db().runAsync("insert into scans (id, created_at, changed_at, data) values (?, ?, ?, ?) on conflict (id) do update set changed_at = excluded.changed_at, data = excluded.data", scan.id, scan.createdAt, scan.changedAt, JSON.stringify(scan));
}

/** Empties the scan but remembers when it was deleted, so sync can tell the person's other phones. */
export async function removeScan(id: string, at: number): Promise<void> {
  await db().runAsync("update scans set data = null, changed_at = ? where id = ?", at, id);
}

export async function loadDeleted(): Promise<readonly Entry[]> {
  const rows = await db().getAllAsync<{ id: string; changed_at: number }>("select id, changed_at from scans where data is null");
  return rows.map((row) => ({ id: row.id, changedAt: row.changed_at, scan: null }));
}

/** Clears pictures no scan uses, left behind when the app was closed in the middle of something. */
export function clearLeftovers(used: readonly string[]): void {
  const keep = new Set(used);
  folder.list().forEach((item) => {
    if (item instanceof File && item.name.endsWith(".jpg") && !keep.has(item.name)) item.delete();
  });
}

export const hasFile = (name: string): boolean => new File(folder, name).exists;

export function deleteFiles(names: readonly string[]): void {
  names.forEach((name) => {
    const file = new File(folder, name);
    if (file.exists) file.delete();
  });
}

export const hasCamera = (): boolean => scanKit.hasCamera();

const nameOf = (uri: string): string => decodeURIComponent(uri.split("/").pop() ?? "");

/** Opens the document camera. Returns the file names of the new pages. */
export async function takePages(): Promise<readonly string[]> {
  db();
  return (await scanKit.scanPages(folder.uri)).map(nameOf);
}

/** Lets the person pick photos. iOS shows the picker itself, so the app never sees the rest of the library. */
export async function pickPhotos(): Promise<readonly string[]> {
  db();
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, orderedSelection: true });
  if (picked.canceled) return [];
  const names: string[] = [];
  // One at a time: full-size photos use a lot of memory.
  for (const asset of picked.assets) {
    const name = `${newId()}.jpg`;
    await scanKit.importPhoto(asset.uri, fileUri(name));
    const copy = new File(asset.uri);
    if (copy.exists) copy.delete();
    names.push(name);
  }
  return names;
}

export const readPage = (name: string): Promise<ReadResult> => scanKit.read(fileUri(name));

export const turnRight = (from: string, to: string): Promise<void> => scanKit.turnRight(fileUri(from), fileUri(to));

export const renderPage = ({ source, output, ...rest }: RenderRequest): Promise<void> => scanKit.render({ ...rest, source: fileUri(source), output: fileUri(output) });

export interface ShareRequest {
  readonly name: string;
  readonly title: string;
  readonly pages: readonly { readonly picture: string; readonly words: readonly Word[] }[];
  readonly password: string | null;
  readonly cards: boolean;
}

/** Makes a file, opens the share sheet, and removes the file afterwards. */
async function shareOnce(name: string, type: Sharing.SharingOptions, make: (file: File) => Promise<void>): Promise<void> {
  if (outbox.exists) outbox.delete();
  outbox.create({ intermediates: true });
  const file = new File(outbox, name);
  try {
    await make(file);
    await Sharing.shareAsync(file.uri, type);
  } finally {
    if (outbox.exists) outbox.delete();
  }
}

export async function sharePdf({ name, pages, ...rest }: ShareRequest): Promise<void> {
  await shareOnce(`${name}.pdf`, { mimeType: "application/pdf", UTI: "com.adobe.pdf" }, (file) => scanKit.writePdf({ ...rest, pages: pages.map(({ picture, words }) => ({ picture: fileUri(picture), words })), output: file.uri }));
}

export const shareSpreadsheet = (name: string, csv: string): Promise<void> => shareOnce(`${name}.csv`, { mimeType: "text/csv", UTI: "public.comma-separated-values-text" }, async (file) => file.write(csv));

export const sharePicture = (picture: string): Promise<void> => Sharing.shareAsync(fileUri(picture), { mimeType: "image/jpeg", UTI: "public.jpeg" });

export const cloudReady = (): Promise<boolean> => scanKit.cloudReady().catch(() => false);

export const cloud: Cloud = {
  list: () => scanKit.cloudList(),
  read: (name) => scanKit.cloudRead(name),
  write: (name, text) => scanKit.cloudWrite(name, text),
  put: (name) => scanKit.cloudPut(fileUri(name), name),
  get: (name) => scanKit.cloudGet(name, fileUri(name)),
  remove: (names) => scanKit.cloudRemove(names),
};

/** Calls back when another phone changes something. Returns how to stop. */
export function watchCloud(changed: () => void): () => void {
  const listening = scanKit.addListener("onCloudChange", changed);
  void scanKit.cloudWatch(true).catch(() => undefined); // sync still runs each time the app opens
  return () => {
    listening.remove();
    void scanKit.cloudWatch(false).catch(() => undefined);
  };
}
