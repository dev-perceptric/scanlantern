// The phone side of a scan: files in the app's own folder, and a list in SQLite. disk.web.ts stands in for it in a browser preview.
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import * as SQLite from "expo-sqlite";
import { scanKit, type ReadResult, type RenderRequest } from "../../modules/scan-kit";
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
    open.execSync("pragma journal_mode = wal; create table if not exists scans (id text primary key, created_at integer not null, data text not null);");
    return open;
  };
})();

export async function loadScans(): Promise<readonly Scan[]> {
  const rows = await db().getAllAsync<{ data: string }>("select data from scans order by created_at desc");
  return rows.map(({ data }) => JSON.parse(data) as Scan); // written only by saveScan
}

export async function saveScan(scan: Scan): Promise<void> {
  await db().runAsync("insert into scans (id, created_at, data) values (?, ?, ?) on conflict (id) do update set data = excluded.data", scan.id, scan.createdAt, JSON.stringify(scan));
}

export async function removeScan(id: string): Promise<void> {
  await db().runAsync("delete from scans where id = ?", id);
}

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

/** Makes the PDF, opens the share sheet, and removes the copy afterwards. */
export async function sharePdf({ name, pages, ...rest }: ShareRequest): Promise<void> {
  if (outbox.exists) outbox.delete();
  outbox.create({ intermediates: true });
  const file = new File(outbox, `${name}.pdf`);
  try {
    await scanKit.writePdf({ ...rest, pages: pages.map(({ picture, words }) => ({ picture: fileUri(picture), words })), output: file.uri });
    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
  } finally {
    if (outbox.exists) outbox.delete();
  }
}

export const sharePicture = (picture: string): Promise<void> => Sharing.shareAsync(fileUri(picture), { mimeType: "image/jpeg", UTI: "public.jpeg" });
