// New pages on their way into a scan. They're written down first, so a scan that gets interrupted is finished the next time the app opens.
import type { Corners, Filter, Page, Scan } from "./types";

/** The whole photo a page was cut from, and where the page is in it. */
export interface Crop {
  readonly original: string;
  readonly corners: Corners;
}

export interface Intake {
  readonly id: string;
  /** Pictures already saved on this phone. */
  readonly files: readonly string[];
  /** For each file that was cut out of a larger photo. */
  readonly crops: Readonly<Record<string, Crop>>;
  readonly filter: Filter;
  /** The scan they're added to, or null for a new one. */
  readonly toScan: string | null;
  /** The page they take the place of, or null to go at the end. */
  readonly instead: string | null;
  /** How often the app started reading them. */
  readonly tries: number;
  readonly at: number;
}

/** After this many interrupted tries, pages are kept as plain pictures, in case reading them is what closes the app. */
export const MAX_TRIES = 2;

interface Steps {
  readonly read: (source: string) => Promise<Page>;
  /** The page as a picture only, without reading it. */
  readonly plain: (source: string) => Promise<Page>;
  readonly onPage: (number: number) => void;
}

/** Makes a page of each picture, one at a time to keep memory low. One that can't be read stays as a picture, and "lost" lists those that can't be opened at all. */
export async function readPages(files: readonly string[], { read, plain, onPage }: Steps): Promise<{ readonly pages: readonly Page[]; readonly lost: readonly string[] }> {
  const pages: Page[] = [];
  const lost: string[] = [];
  for (const [index, source] of files.entries()) {
    onPage(index + 1);
    try {
      pages.push(await read(source).catch(() => plain(source)));
    } catch {
      lost.push(source);
    }
  }
  return { pages, lost };
}

/** Every picture that belongs to it. */
export const picturesIn = ({ files, crops }: Pick<Intake, "files" | "crops">): readonly string[] => [...files, ...Object.values(crops).map(({ original }) => original)];

/** True when its pages already reached a scan, and only the note about them was left behind. */
export const isDone = ({ files }: Intake, scans: readonly Scan[]): boolean => scans.some(({ pages, deletedPages }) => [...pages, ...deletedPages].some(({ source }) => files.includes(source)));
