// What the Swift module offers. Pictures and folders are file:// addresses.
import type { Reminder } from "../../../src/lib/identity";
import type { Report } from "../../../src/lib/receipt-list";
import type { SearchItem } from "../../../src/lib/search-items";
import type { Box, CalendarEvent, Corners, Filter, Item, PageCode, Point, Word } from "../../../src/lib/types";

export interface ReadResult {
  readonly width: number;
  readonly height: number;
  readonly words: readonly Word[];
  readonly codes: readonly PageCode[];
  readonly blurry: boolean;
}

export interface RenderRequest {
  readonly source: string;
  readonly output: string;
  readonly filter: Filter;
  readonly marks: readonly Box[];
  readonly items: readonly Item[];
}

export const PAPERS = ["fit", "a4", "letter"] as const;
export type Paper = (typeof PAPERS)[number];

export interface PdfRequest {
  readonly paper: Paper;
  readonly numbers: boolean;
  readonly small: boolean;
  readonly report: Report | null;
  readonly pages: readonly { readonly picture: string; readonly words: readonly Word[] }[];
  readonly output: string;
  readonly title: string;
  readonly password: string | null;
  readonly cards: boolean;
}

export interface Language {
  /** Such as "es". */
  readonly code: string;
  /** In the phone's own language, such as "Spanish". */
  readonly name: string;
}

/** Apple's language model: "off" while Apple Intelligence is turned off, "loading" while it downloads, and "none" on phones without it. */
export type HelperState = "ready" | "off" | "loading" | "none";

export interface Answer {
  readonly text: string;
  /** True when only the start of a long text was read. */
  readonly part: boolean;
}

export interface ScanKit {
  readonly hasCamera: () => boolean;
  readonly scanPages: (folder: string) => Promise<readonly string[]>;
  /** Returns the corners when a sheet was cut out of the photo. The whole photo is saved only then. */
  readonly importPhoto: (source: string, output: string, whole: string) => Promise<Corners | null>;
  readonly crop: (source: string, corners: readonly Point[], output: string) => Promise<void>;
  readonly writeBackup: (folder: string, output: string, password: string) => Promise<void>;
  readonly readBackup: (source: string, folder: string, password: string) => Promise<void>;
  readonly read: (source: string) => Promise<ReadResult>;
  readonly turnRight: (source: string, output: string) => Promise<void>;
  readonly render: (request: RenderRequest) => Promise<void>;
  /** Writes a line of text all over a copy of the picture. */
  readonly stamp: (source: string, output: string, text: string) => Promise<void>;
  /** Covers text with other text, such as a translation. */
  readonly patch: (source: string, output: string, patches: readonly { readonly box: Box; readonly text: string }[]) => Promise<void>;
  /** Saves a QR code as a PNG picture. */
  readonly writeCode: (text: string, output: string) => Promise<void>;
  readonly joinWifi: (network: string, password: string | null) => Promise<void>;
  /** False when the person says no. */
  readonly askReminders: () => Promise<boolean>;
  readonly setReminders: (reminders: readonly Reminder[]) => Promise<void>;
  /** False when the person cancels. */
  readonly addEvent: (event: CalendarEvent) => Promise<boolean>;
  readonly writePdf: (request: PdfRequest) => Promise<void>;
  readonly pdfInfo: (source: string, password: string | null) => Promise<{ readonly pages: number; readonly locked: boolean }>;
  /** All text inside a PDF. */
  readonly pdfText: (source: string, password: string | null) => Promise<string>;
  /** Saves one page of a PDF as a picture. */
  readonly pdfPage: (source: string, index: number, password: string | null, output: string) => Promise<void>;
  /** False when the person cancels. */
  readonly addContact: (vcard: string) => Promise<boolean>;
  /** Empty when this iPhone can't translate. */
  readonly languages: () => Promise<readonly Language[]>;
  readonly translate: (texts: readonly string[], target: string) => Promise<readonly string[]>;
  readonly protectFolder: (folder: string) => void;
  /** False without an iCloud account, or with iCloud Drive turned off. */
  readonly cloudReady: () => Promise<boolean>;
  readonly cloudList: () => Promise<readonly string[]>;
  readonly cloudRead: (name: string) => Promise<string>;
  readonly cloudWrite: (name: string, text: string) => Promise<void>;
  readonly cloudPut: (source: string, name: string) => Promise<void>;
  /** Throws while iCloud is still downloading the file. */
  readonly cloudGet: (name: string, output: string) => Promise<void>;
  readonly cloudRemove: (names: readonly string[]) => Promise<void>;
  readonly cloudWatch: (on: boolean) => Promise<void>;
  /** What was asked for outside the app since the last call. */
  readonly takeDoors: () => readonly string[];
  readonly setSearch: (scans: readonly SearchItem[]) => Promise<void>;
  readonly helperState: () => HelperState;
  readonly answer: (text: string, question: string | null) => Promise<Answer>;
  readonly addListener: (event: "onCloudChange" | "onDoor", listener: () => void) => { readonly remove: () => void };
}
