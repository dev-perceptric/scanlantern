// Stands in for the phone when previewing screens in a browser. Scans are made up and forgotten on reload.
import type { Answer, HelperState, Language, RenderRequest } from "../../modules/scan-kit/src/types";
import type { PdfLook, ShareRequest } from "./disk";
import { docx, xlsx, type Block } from "./docx";
import type { Crop, Intake } from "./intake";
import type { Reminder } from "./identity";
import type { Patch } from "./paragraphs";
import type { SearchItem } from "./search-items";
import type { Table } from "./tables";
import type { Cloud, Entry } from "./sync";
import type { Box, CalendarEvent, Corners, Item, Page, PageCode, Point, Scan, Word } from "./types";

const WIDTH = 1000;
const LINE = 62;
const TOP = 150;
const CHAR = 19;

const SAMPLES: readonly { readonly height: number; readonly lines: readonly string[]; readonly code?: PageCode }[] = [
  { height: 1414, lines: ["RENTAL AGREEMENT", "", "Between Harbor Homes and A. Sample", "Flat 4, 12 Example Street", "", "Monthly rent: 950.00", "Deposit: 1,900.00", "Starts 1 February 2027", "", "The tenant keeps the flat in good order", "and tells the owner about damage soon.", "", "Account number 0012 3456 7890"], code: { value: "https://harbor.example/pay", format: "qr", x: 0.7, y: 0.08, w: 0.2, h: 0.14 } },
  { height: 631, lines: ["DRIVER LICENSE", "SAMPLE ANNA", "DOB 01/02/1990", "No X1234567", "EXP 03/04/2030"] },
  { height: 1950, lines: ["CORNER COFFEE", "12 Market Street", "", "12/05/2026 09:14", "", "Flat white                 4.50", "Bagel                      6.25", "", "Subtotal                  10.75", "Sales tax                  0.94", "TOTAL                    $11.69", "", "VISA 4242                 11.69", "", "Thank you"] },
  { height: 600, lines: ["NORTHWIND LLC", "Anna Sample", "Head of Sales", "M: +1 (555) 010-0199", "anna@northwind.example", "www.northwind.example", "12 Market Street, Springfield, IL 62701"] },
];

/** An open book, handed over by another app. */
const BOOK: (typeof SAMPLES)[number] & { readonly blurry: boolean } = { height: 700, blurry: true, lines: ["CHAPTER ONE             She opened", "The lamp was old and    the door and", "had a crack in it.      looked outside.", "Nobody knew who         It was snowing", "had made it.            again."] };

const pictures = new Map<string, string>();
const pages = new Map<string, (typeof SAMPLES)[number]>();
let count = 0;
let picked = 0;

export const newId = (): string => `${Date.now()}-${(count += 1)}`;
export const fileUri = (name: string): string => pictures.get(name) ?? "";

const wordsOf = ({ lines, height }: (typeof SAMPLES)[number]): readonly Word[] =>
  lines.flatMap((text, line) => {
    let at = 0;
    return text.split(" ").filter(Boolean).map((word) => {
      const start = text.indexOf(word, at);
      at = start + word.length;
      return { text: word, line, x: (90 + start * CHAR) / WIDTH, y: (TOP + line * LINE - 30) / height, w: (word.length * CHAR) / WIDTH, h: 40 / height };
    });
  });

const rect = ({ x, y, w, h }: Box, height: number): string => `<rect x="${x * WIDTH}" y="${y * height}" width="${w * WIDTH}" height="${h * height}" fill="#000"/>`;

function draw(name: string, sample: (typeof SAMPLES)[number], marks: readonly Box[] = [], items: readonly Item[] = [], paper = "#fff"): void {
  const text = sample.lines.map((line, index) => `<text x="90" y="${TOP + index * LINE}" font-family="monospace" font-size="31.6" fill="#222" xml:space="preserve">${line}</text>`).join("");
  const ink = items.map((item) => {
    const [x, y, w, h] = [item.box.x * WIDTH, item.box.y * sample.height, item.box.w * WIDTH, item.box.h * sample.height];
    if (item.type === "text") return `<text x="${x}" y="${y + h * 0.8}" font-family="sans-serif" font-size="${h * 0.84}" fill="#101f59">${item.text}</text>`;
    return item.strokes.map((stroke) => `<polyline fill="none" stroke="#101f59" stroke-width="6" points="${stroke.map((point) => `${x + point.x * w},${y + point.y * h}`).join(" ")}"/>`).join("");
  }).join("");
  pictures.set(name, `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${sample.height}"><rect width="100%" height="100%" fill="${paper}"/>${text}${sample.code ? rect(sample.code, sample.height).replace("#000", "#999") : ""}${marks.map((mark) => rect(mark, sample.height)).join("")}${ink}</svg>`)}`);
}

export interface Picked {
  readonly files: readonly string[];
  readonly crops: Readonly<Record<string, Crop>>;
  readonly failed: number;
}

const take = async (sample: (typeof SAMPLES)[number]): Promise<Picked> => {
  const name = `${newId()}.jpg`;
  pages.set(name, sample);
  draw(name, sample);
  return { files: [name], crops: {}, failed: 0 };
};

export const loadScans = async (): Promise<readonly Scan[]> => [];
export const saveScan = async (_scan: Scan): Promise<void> => undefined;
export const removeScan = async (_id: string, _at: number): Promise<void> => undefined;
export const loadDeleted = async (): Promise<readonly Entry[]> => [];
export const saveIntake = async (_intake: Intake): Promise<void> => undefined;
export const dropIntake = async (_id: string): Promise<void> => undefined;
const kept = new Map<string, string>();
export const loadKept = async (name: string): Promise<string | null> => kept.get(name) ?? null;
export const saveKept = async (name: string, data: string): Promise<void> => void kept.set(name, data);
export const loadIntakes = async (): Promise<readonly Intake[]> => [];
export const settle = async (_names: readonly string[]): Promise<void> => undefined;
export const sizeOf = async (name: string) => ({ width: WIDTH, height: (pages.get(name) ?? SAMPLES[0]).height });
export const clearLeftovers = (_used: readonly string[]): void => undefined;
export const hasFile = (name: string): boolean => pictures.has(name);
export const deleteFiles = (_names: readonly string[]): void => undefined;
export const hasCamera = (): boolean => true;
export const takePages = (): Promise<Picked> => take(SAMPLES[0]);
export const pickPhotos = (): Promise<Picked> => take(SAMPLES[1 + (picked++ % 3)]);

export const pickFiles = async (_ask: unknown, progress: (text: string) => void): Promise<Picked> => {
  progress("Opening page 1 of 2");
  return { files: [...(await take(SAMPLES[0])).files, ...(await take(SAMPLES[2])).files], crops: {}, failed: 1 };
};
export const copyFile = async (name: string): Promise<string> => {
  const copy = `${newId()}.jpg`;
  pictures.set(copy, pictures.get(name) ?? "");
  pages.set(copy, pages.get(name) ?? SAMPLES[0]);
  return copy;
};

export const readPage = async (name: string) => {
  const sample = pages.get(name) ?? SAMPLES[0];
  return { width: WIDTH, height: sample.height, words: wordsOf(sample), codes: [...(sample.code ? [sample.code] : [])], blurry: "blurry" in sample };
};

/** Shows the same page, since this preview has no real photo to cut. */
export const cropPage = async (from: string, _corners: Corners | readonly Point[], to: string): Promise<void> => turnRight(from, to);

export interface OpenBackup {
  readonly list: string;
  readonly take: (picture: string) => Promise<void>;
  readonly close: () => void;
}
let backup: { readonly list: string; readonly password: string } | null = null;
export const shareBackup = async (name: string, list: string, files: readonly string[], password: string): Promise<void> => {
  backup = { list, password };
  console.info(`Would share ${name}.scanlantern with ${files.length} pictures`);
};
export const openBackup = async (ask: () => Promise<string | null>): Promise<OpenBackup | null> => {
  const password = await ask();
  if (password === null) return null;
  if (backup?.password !== password) throw new Error("That password didn't open this backup. Check it and try again.");
  return { list: backup.list, take: async () => undefined, close: () => undefined };
};

export const turnRight = async (from: string, to: string): Promise<void> => {
  const sample = pages.get(from) ?? SAMPLES[0];
  pages.set(to, sample);
  draw(to, sample);
};

export const renderPage = async ({ source, output, marks, items, filter }: RenderRequest): Promise<void> => draw(output, pages.get(source) ?? SAMPLES[0], marks, items, filter === "original" ? "#efe6d2" : "#fff");

export const sharePdf = async ({ name, stamp, look, report, pages: shared }: ShareRequest): Promise<void> => console.info(`Would share ${name}.pdf${stamp ? ` marked "${stamp}"` : ""}, ${shared.length} pages, ${JSON.stringify(look)}${report ? `, report of ${report.rows.length} rows` : ""}`);
export const shareSpreadsheet = async (name: string, csv: string): Promise<void> => console.info(`Would share ${name}.csv\n${csv}`);
export type { Language };
export const shareWord = async (name: string, text: readonly (readonly Block[])[]): Promise<void> => console.info(`Would share ${name}.docx, ${docx(text).length} bytes`);
export const shareContact = async (name: string, vcard: string): Promise<void> => console.info(`Would share ${name}.vcf\n${vcard}`);
export const addContact = async (_vcard: string): Promise<boolean> => true;
export const languages = async (): Promise<readonly Language[]> => [{ code: "fr", name: "French" }, { code: "es", name: "Spanish" }, { code: "vi", name: "Vietnamese" }];
export const translate = async (texts: readonly string[], target: string): Promise<readonly string[]> => texts.map((text) => `[${target}] ${text}`);
export const sharePicture = async (name: string, _page: Page, stamp: string | null): Promise<void> => console.info(`Would share ${name}.jpg${stamp ? ` marked "${stamp}"` : ""}`);

export const PLAIN_PDF: PdfLook = { paper: "fit", numbers: false, small: false };
export const shareExcel = async (name: string, tables: readonly Table["rows"][]): Promise<void> => console.info(`Would share ${name}.xlsx, ${xlsx(tables).length} bytes ${JSON.stringify(tables)}`);
export const makeCode = async (text: string): Promise<string> => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><text y="5" font-size="0.6">${text.replace(/[<&]/g, "")}</text></svg>`)}`;
export const shareCode = async (_picture: string): Promise<void> => console.info("Would share QR code.png");
export const joinWifi = async (network: string, _password: string | null): Promise<void> => console.info(`Would join ${network}`);
export const addEvent = async (_event: CalendarEvent): Promise<boolean> => true;
export const askReminders = async (): Promise<boolean> => true;
export const setReminders = async (reminders: readonly Reminder[]): Promise<void> => void (reminders.length && console.info(`Would remind on ${reminders.map(({ day }) => day).join()}`));
export const patchPages = async (list: readonly { readonly page: Page; readonly patches: readonly Patch[] }[]): Promise<readonly string[]> => list.map(({ page }) => fileUri(page.picture));
export const sharePictures = async (name: string, pictures: readonly string[]): Promise<void> => console.info(`Would share ${name}.pdf with ${pictures.length} pages`);

/** The browser walk puts what it asks for in a global list. */
const asked = globalThis as { doors?: string[] };
export const takeDoors = (): readonly string[] => asked.doors?.splice(0) ?? [];
export function onDoor(opened: () => void): () => void {
  addEventListener("door", opened);
  return () => removeEventListener("door", opened);
}
export const openFiles = async (_files: readonly { readonly uri: string }[], _ask: unknown, _progress: unknown): Promise<Picked> => take(BOOK);
export const setSearch = async (scans: readonly SearchItem[]): Promise<void> => console.info(`Would show in iPhone search: ${scans.map(({ title }) => title).join(", ")}`);
export const helperState = (): HelperState => "ready";
export const answer = async (_text: string, question: string | null): Promise<Answer> => ({ text: question ? "The lease starts on 1 February 2027. It doesn't give an end date." : "This is a rental agreement for Flat 4, 12 Example Street. The rent is 950.00 a month, with a deposit of 1,900.00. It starts on 1 February 2027.", part: false });

const drive = new Map<string, string>();
export const cloudReady = async (): Promise<boolean> => true;
export const watchCloud = (_changed: () => void): (() => void) => () => undefined;
export const cloud: Cloud = {
  list: async () => [...drive.keys()],
  read: async (name) => drive.get(name) ?? "",
  write: async (name, text) => void drive.set(name, text),
  put: async (name) => void drive.set(name, ""),
  get: async () => undefined,
  remove: async (names) => names.forEach((name) => drive.delete(name)),
};
