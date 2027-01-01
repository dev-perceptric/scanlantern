// The phone side of a scan: files in the app's own folder, and a list in SQLite. disk.web.ts stands in for it in a browser preview.
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import * as SQLite from "expo-sqlite";
import { Image } from "react-native";
import { scanKit, type Answer, type HelperState, type Language, type Paper, type ReadResult, type RenderRequest } from "../../modules/scan-kit";
import { docx, xlsx, type Block } from "./docx";
import { leakedText, readableUnder } from "./finished";
import type { Crop, Intake } from "./intake";
import { shareableWords } from "./page";
import type { Reminder } from "./identity";
import type { Patch } from "./paragraphs";
import type { Report } from "./receipt-list";
import type { SearchItem } from "./search-items";
import type { Table } from "./tables";
import type { Cloud, Entry } from "./sync";
import type { CalendarEvent, Corners, Page, Point, Scan, Word } from "./types";

export type { Answer, Language };

const folder = new Directory(Paths.document, "scans");
/** Where the camera leaves its pages. Whatever is still here when the app opens belongs to a scan that was interrupted. */
const inbox = new Directory(folder, "new");
const outbox = new Directory(Paths.cache, "share");

export const newId = (): string => Crypto.randomUUID();

/** iOS moves the app's folder on updates, so only file names are saved, never full addresses. */
export const fileUri = (name: string): string => new File(folder, name).uri;

const db = (() => {
  let open: SQLite.SQLiteDatabase | null = null;
  return (): SQLite.SQLiteDatabase => {
    if (open) return open;
    folder.create({ intermediates: true, idempotent: true });
    inbox.create({ idempotent: true });
    [folder, inbox].forEach(({ uri }) => scanKit.protectFolder(uri));
    open = SQLite.openDatabaseSync("scans.db", {}, decodeURIComponent(folder.uri.replace("file://", "")));
    open.execSync("pragma journal_mode = wal; create table if not exists scans (id text primary key, created_at integer not null, changed_at integer not null, data text); create table if not exists intakes (id text primary key, data text not null); create table if not exists kept (name text primary key, data text not null);");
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

/** Small things that stay on this phone, such as saved signatures. */
export async function loadKept(name: string): Promise<string | null> {
  return (await db().getFirstAsync<{ data: string }>("select data from kept where name = ?", name))?.data ?? null;
}

export async function saveKept(name: string, data: string): Promise<void> {
  await db().runAsync("insert or replace into kept (name, data) values (?, ?)", name, data);
}

/** Writes down pages that still have to be read. */
export async function saveIntake(intake: Intake): Promise<void> {
  await db().runAsync("insert or replace into intakes (id, data) values (?, ?)", intake.id, JSON.stringify(intake));
}

export async function dropIntake(id: string): Promise<void> {
  await db().runAsync("delete from intakes where id = ?", id);
}

/** Pages that were never finished, with any the camera took just before the app was closed. */
export async function loadIntakes(): Promise<readonly Intake[]> {
  const rows = await db().getAllAsync<{ data: string }>("select data from intakes order by rowid");
  const known = rows.map(({ data }) => JSON.parse(data) as Intake); // written only by saveIntake
  const claimed = new Set(known.flatMap(({ files }) => files));
  const loose = inbox.list().map(({ name }) => name).filter((name) => name.endsWith(".jpg") && !claimed.has(name)).sort();
  return loose.length ? [...known, { id: newId(), files: loose, crops: {}, filter: "clean", toScan: null, instead: null, tries: 0, at: Date.now() }] : known;
}

/** Moves new camera pages next to the others. */
export async function settle(names: readonly string[]): Promise<void> {
  for (const name of names) {
    const file = new File(inbox, name);
    if (file.exists) await file.move(new File(folder, name));
  }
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

export interface Picked {
  /** The file names of the new pages. */
  readonly files: readonly string[];
  /** For files that were cut out of a larger photo. */
  readonly crops: Readonly<Record<string, Crop>>;
  /** How many pictures or pages couldn't be opened. */
  readonly failed: number;
}
const NOTHING: Picked = { files: [], crops: {}, failed: 0 };

/** Opens the document camera. */
export async function takePages(): Promise<Picked> {
  db();
  return { files: (await scanKit.scanPages(inbox.uri)).map(nameOf), crops: {}, failed: 0 };
}

/** Saves pictures one at a time, since full-size photos use a lot of memory. One that can't be opened doesn't stop the others. */
class Saver {
  private readonly files: string[] = [];
  private readonly crops: Record<string, Crop> = {};
  private readonly errors: unknown[] = [];

  /** Cuts the sheet out of a photo, and keeps the whole photo so the crop can be changed. */
  async photo(uri: string): Promise<void> {
    const original = `${newId()}.jpg`;
    await this.save(async (output) => {
      const corners = await scanKit.importPhoto(uri, output, fileUri(original));
      if (corners) this.crops[nameOf(output)] = { original, corners };
    });
  }

  async save(make: (output: string) => Promise<void>): Promise<void> {
    const name = `${newId()}.jpg`;
    try {
      await make(fileUri(name));
      this.files.push(name);
    } catch (error) {
      this.skip(error);
    }
  }

  skip(error: unknown): void {
    this.errors.push(error);
  }

  /** Throws the first problem when nothing could be opened. */
  result(): Picked {
    if (!this.files.length && this.errors.length) throw this.errors[0];
    return { files: this.files, crops: this.crops, failed: this.errors.length };
  }
}

/** Lets the person pick photos. iOS shows the picker itself, so the app never sees the rest of the library. */
export async function pickPhotos(): Promise<Picked> {
  db();
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, orderedSelection: true });
  if (picked.canceled) return NOTHING;
  const saver = new Saver();
  for (const { uri } of picked.assets) {
    await saver.photo(uri);
    const copy = new File(uri);
    if (copy.exists) copy.delete();
  }
  return saver.result();
}

/** Asks for the password of a locked PDF. Null means the person gave up. */
export type AskPassword = (file: string, wrong: boolean) => Promise<string | null>;
const MAX_PDF_PAGES = 100;

async function openPdf(file: string, name: string, ask: AskPassword): Promise<{ readonly pages: number; readonly password: string | null } | null> {
  let password: string | null = null;
  for (;;) {
    const { pages, locked } = await scanKit.pdfInfo(file, password);
    if (pages > MAX_PDF_PAGES) throw new Error(`${name} has ${pages} pages. ScanLantern can open up to ${MAX_PDF_PAGES} at once, so try a shorter part of it.`);
    if (!locked) return { pages, password };
    password = await ask(name, password !== null);
    if (password === null) return null;
  }
}

/** Lets the person pick PDFs and pictures from the Files app. */
export async function pickFiles(ask: AskPassword, progress: (text: string) => void): Promise<Picked> {
  const picked = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*"], multiple: true });
  return picked.canceled ? NOTHING : openFiles(picked.assets, ask, progress);
}

/** Opens copies of PDFs and pictures, and deletes them afterwards. Each PDF page becomes a picture, so a black box removes what's under it. */
export async function openFiles(files: readonly { readonly uri: string; readonly name?: string; readonly mimeType?: string }[], ask: AskPassword, progress: (text: string) => void): Promise<Picked> {
  db();
  const saver = new Saver();
  try {
    for (const { uri, name = nameOf(uri), mimeType } of files) {
      if (mimeType !== "application/pdf" && !name.toLowerCase().endsWith(".pdf")) {
        await saver.photo(uri);
        continue;
      }
      const pdf = await openPdf(uri, name, ask).catch((error: unknown) => {
        saver.skip(error);
        return null;
      });
      for (let index = 0; pdf && index < pdf.pages; index += 1) {
        progress(`Opening page ${index + 1} of ${pdf.pages}`);
        await saver.save((output) => scanKit.pdfPage(uri, index, pdf.password, output));
      }
    }
    return saver.result();
  } finally {
    // A locked PDF shouldn't stay behind.
    files.map(({ uri }) => new File(uri)).forEach((copy) => copy.exists && copy.delete());
  }
}

/** Copies a picture under a new name, because each scan deletes its own files. */
export async function copyFile(name: string): Promise<string> {
  const copy = `${newId()}.jpg`;
  await new File(folder, name).copy(new File(folder, copy));
  return copy;
}

export const readPage = (name: string): Promise<ReadResult> => scanKit.read(fileUri(name));

export async function sizeOf(name: string): Promise<{ readonly width: number; readonly height: number }> {
  const { width, height } = await Image.getSize(fileUri(name));
  return { width, height };
}

/** Cuts a page out of a photo by its corners. */
export const cropPage = (from: string, corners: Corners | readonly Point[], to: string): Promise<void> => scanKit.crop(fileUri(from), corners, fileUri(to));

export const turnRight = (from: string, to: string): Promise<void> => scanKit.turnRight(fileUri(from), fileUri(to));

export const renderPage = ({ source, output, ...rest }: RenderRequest): Promise<void> => scanKit.render({ ...rest, source: fileUri(source), output: fileUri(output) });

export interface ShareRequest {
  readonly name: string;
  readonly title: string;
  readonly pages: readonly Page[];
  readonly password: string | null;
  readonly cards: boolean;
  /** A line written all over each page, such as "Copy for Acme Bank only". */
  readonly stamp: string | null;
  readonly look: PdfLook;
  readonly report: Report | null;
}

export interface PdfLook {
  readonly paper: Paper;
  readonly numbers: boolean;
  readonly small: boolean;
}

export const PLAIN_PDF: PdfLook = { paper: "fit", numbers: false, small: false };
const PDF = { mimeType: "application/pdf", UTI: "com.adobe.pdf" } as const;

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

const LEAK = "Something under a black box could still be read, so we stopped this file. Make that box a little larger and try again.";

/** Reads the picture that's about to be shared, and stops if anything shows under a black box. */
async function checkPicture(page: Page): Promise<void> {
  if (page.marks.length && readableUnder(page, (await readPage(page.picture)).words).length) throw new Error(LEAK);
}

/** The page's picture, or a marked copy of it. */
async function pictureFor({ id, picture }: Page, stamp: string | null): Promise<string> {
  if (!stamp) return fileUri(picture);
  const copy = new File(outbox, `${id}.jpg`);
  await scanKit.stamp(fileUri(picture), copy.uri, stamp);
  return copy.uri;
}

export async function sharePdf({ name, title, pages, password, cards, stamp, look, report }: ShareRequest): Promise<void> {
  await shareOnce(`${name}.pdf`, PDF, async (file) => {
    const ready: { readonly picture: string; readonly words: readonly Word[] }[] = [];
    for (const page of pages) {
      await checkPicture(page);
      ready.push({ picture: await pictureFor(page, stamp), words: shareableWords(page) });
    }
    await scanKit.writePdf({ title, password, cards, ...look, report, pages: ready, output: file.uri });
    // Then the finished file is opened again, the way someone else would.
    if (password && !(await scanKit.pdfInfo(file.uri, null)).locked) throw new Error("The password didn't lock this file, so we stopped it. Please try again.");
    if (leakedText(pages, await scanKit.pdfText(file.uri, password)).length) throw new Error(LEAK);
  });
}

export async function sharePicture(name: string, page: Page, stamp: string | null): Promise<void> {
  await checkPicture(page);
  await shareOnce(`${name}.jpg`, { mimeType: "image/jpeg", UTI: "public.jpeg" }, async (file) => new File(await pictureFor(page, stamp)).copy(file));
}

export const shareSpreadsheet = (name: string, csv: string): Promise<void> => shareOnce(`${name}.csv`, { mimeType: "text/csv", UTI: "public.comma-separated-values-text" }, async (file) => file.write(csv));

export const shareExcel = (name: string, tables: readonly Table["rows"][]): Promise<void> => shareOnce(`${name}.xlsx`, { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", UTI: "org.openxmlformats.spreadsheetml.sheet" }, async (file) => file.write(xlsx(tables)));

export const shareWord = (name: string, pages: readonly (readonly Block[])[]): Promise<void> => shareOnce(`${name}.docx`, { mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", UTI: "org.openxmlformats.wordprocessingml.document" }, async (file) => file.write(docx(pages)));

export const shareContact = (name: string, vcard: string): Promise<void> => shareOnce(`${name}.vcf`, { mimeType: "text/vcard", UTI: "public.vcard" }, async (file) => file.write(vcard));
const codeFile = new File(Paths.cache, "code.png");

/** Draws a QR code and returns its picture. Only the last one is kept. */
export async function makeCode(text: string): Promise<string> {
  await scanKit.writeCode(text, codeFile.uri);
  return `${codeFile.uri}?${newId()}`; // a new address, so the old picture isn't shown again
}
export const shareCode = (_picture: string): Promise<void> => shareOnce("QR code.png", { mimeType: "image/png", UTI: "public.png" }, (file) => codeFile.copy(file));

export const joinWifi = (network: string, password: string | null): Promise<void> => scanKit.joinWifi(network, password);
export const addEvent = (event: CalendarEvent): Promise<boolean> => scanKit.addEvent(event);
export const askReminders = (): Promise<boolean> => scanKit.askReminders();
export const setReminders = (reminders: readonly Reminder[]): Promise<void> => scanKit.setReminders(reminders);

const translated = new Directory(Paths.cache, "translated");

/** Draws pages with other text in place of their own. Returns the pictures, which last until the next call. */
export async function patchPages(pages: readonly { readonly page: Page; readonly patches: readonly Patch[] }[]): Promise<readonly string[]> {
  if (translated.exists) translated.delete();
  translated.create({ intermediates: true });
  scanKit.protectFolder(translated.uri);
  const pictures: string[] = [];
  for (const { page, patches } of pages) {
    const file = new File(translated, `${newId()}.jpg`);
    await scanKit.patch(fileUri(page.picture), file.uri, patches);
    pictures.push(file.uri);
  }
  return pictures;
}

export const sharePictures = (name: string, pictures: readonly string[]): Promise<void> => shareOnce(`${name}.pdf`, PDF, (file) => scanKit.writePdf({ title: name, password: null, cards: false, ...PLAIN_PDF, report: null, pages: pictures.map((picture) => ({ picture, words: [] })), output: file.uri }));

export const addContact = (vcard: string): Promise<boolean> => scanKit.addContact(vcard);

export const languages = async (): Promise<readonly Language[]> => [...(await scanKit.languages())].sort((a, b) => a.name.localeCompare(b.name));
export const translate = (texts: readonly string[], target: string): Promise<readonly string[]> => scanKit.translate(texts, target);

const BACKUP_LIST = "scans.json";
const stage = new Directory(Paths.cache, "backup");

/** Puts all scans with their pictures in one locked file, and opens the share sheet. */
export async function shareBackup(name: string, list: string, pictures: readonly string[], password: string): Promise<void> {
  if (stage.exists) stage.delete();
  stage.create({ intermediates: true });
  try {
    scanKit.protectFolder(stage.uri);
    new File(stage, BACKUP_LIST).write(list);
    for (const picture of pictures) await new File(folder, picture).copy(new File(stage, picture));
    await shareOnce(`${name}.scanlantern`, { mimeType: "application/octet-stream", UTI: "public.data" }, (file) => scanKit.writeBackup(stage.uri, file.uri, password));
  } finally {
    if (stage.exists) stage.delete();
  }
}

export interface OpenBackup {
  readonly list: string;
  /** Copies a picture out of the backup, unless this phone has it already. */
  readonly take: (picture: string) => Promise<void>;
  readonly close: () => void;
}

/** Opens a backup from the Files app. Null when the person changed their mind. */
export async function openBackup(ask: () => Promise<string | null>): Promise<OpenBackup | null> {
  db();
  const picked = await DocumentPicker.getDocumentAsync({ type: "*/*" });
  const file = picked.canceled ? null : new File(picked.assets[0].uri);
  if (!file) return null;
  const close = (): void => {
    if (stage.exists) stage.delete();
  };
  try {
    const password = await ask();
    if (password === null) return null;
    close();
    stage.create({ intermediates: true });
    scanKit.protectFolder(stage.uri);
    await scanKit.readBackup(file.uri, stage.uri, password);
    const list = new File(stage, BACKUP_LIST);
    if (!list.exists) throw new Error("This isn't a ScanLantern backup.");
    return {
      list: await list.text(),
      take: async (picture) => {
        if (!hasFile(picture)) await new File(stage, picture).copy(new File(folder, picture));
      },
      close,
    };
  } catch (error) {
    close();
    throw error;
  } finally {
    if (file.exists) file.delete(); // the picker hands over a copy
  }
}

export const cloudReady = (): Promise<boolean> => scanKit.cloudReady().catch(() => false);

export const cloud: Cloud = {
  list: () => scanKit.cloudList(),
  read: (name) => scanKit.cloudRead(name),
  write: (name, text) => scanKit.cloudWrite(name, text),
  put: (name) => scanKit.cloudPut(fileUri(name), name),
  get: (name) => scanKit.cloudGet(name, fileUri(name)),
  remove: (names) => scanKit.cloudRemove(names),
};

export const takeDoors = (): readonly string[] => scanKit.takeDoors();
/** Calls back when something is asked for outside the app. Returns how to stop. */
export function onDoor(opened: () => void): () => void {
  const listening = scanKit.addListener("onDoor", opened);
  return () => listening.remove();
}

export const setSearch = (scans: readonly SearchItem[]): Promise<void> => scanKit.setSearch(scans);
export const helperState = (): HelperState => scanKit.helperState();
export const answer = (text: string, question: string | null): Promise<Answer> => scanKit.answer(text, question);

/** Calls back when another phone changes something. Returns how to stop. */
export function watchCloud(changed: () => void): () => void {
  const listening = scanKit.addListener("onCloudChange", changed);
  void scanKit.cloudWatch(true).catch(() => undefined); // sync still runs each time the app opens
  return () => {
    listening.remove();
    void scanKit.cloudWatch(false).catch(() => undefined);
  };
}
