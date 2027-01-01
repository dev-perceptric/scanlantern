// All scans, kept in memory and saved on the phone after each change.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { askPassword } from "@/components/dialogs";
import { contactFrom, contactTitle } from "./contact";
import { guessKind } from "./detect";
import * as disk from "./disk";
import { linesOf, rotateBox, rotateSignature, shareableWords } from "./page";
import { phoneRegion, readReceipt, rowsOf } from "./receipt";
import { nextChange, picturesOf, sync, type Cloud, type SyncResult } from "./sync";
import { suggestTitle } from "./title";
import type { Code, Page, Receipt, Scan } from "./types";

export type Source = "camera" | "photos" | "files";
type PageEdit = Partial<Pick<Page, "filter" | "marks" | "signature">>;

interface Library {
  /** Null while the list is loading. */
  readonly scans: readonly Scan[] | null;
  readonly error: string | null;
  /** What the app is doing with new pages, or null. */
  readonly busy: string | null;
  /** Adds pages from the camera, photos or files. Returns the scan they went to, or null when nothing was added. */
  readonly add: (from: Source, toScan?: string) => Promise<Scan | null>;
  /** Copies another scan's pages to the end of this one. */
  readonly combine: (id: string, otherId: string) => Promise<void>;
  readonly addCode: (code: Code) => Promise<Scan>;
  readonly change: (id: string, edit: Partial<Pick<Scan, "title" | "kind" | "pages" | "receipt">>) => Promise<void>;
  readonly editPage: (scanId: string, pageId: string, edit: PageEdit) => Promise<void>;
  readonly turnPage: (scanId: string, pageId: string) => Promise<void>;
  readonly removePage: (scanId: string, pageId: string) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  readonly syncWith: (cloud: Cloud) => Promise<SyncResult>;
}

const LibraryContext = createContext<Library | null>(null);

const filesOf = (pages: readonly Page[]): readonly string[] => picturesOf({ pages });
const receiptOn = (pages: readonly Page[]): Receipt => readReceipt(pages.flatMap((page) => rowsOf(shareableWords(page))), phoneRegion(), new Date());

/** A first name for a scan, from what's on it. */
function nameFor(kind: Scan["kind"], pages: readonly Page[], at: Date): string {
  if (kind === "receipt") return suggestTitle(kind, rowsOf(pages[0].words), at);
  const person = kind === "card" ? contactTitle(contactFrom(pages[0].words)) : null;
  return suggestTitle(kind, person ? [person] : pages.flatMap((page) => linesOf(page.words)), at);
}

async function makePage(source: string, filter: Page["filter"]): Promise<{ readonly page: Page; readonly codes: readonly Code[] }> {
  const { codes, ...read } = await disk.readPage(source);
  const picture = `${disk.newId()}.jpg`;
  const page: Page = { id: disk.newId(), source, picture, filter, marks: [], signature: null, ...read };
  await disk.renderPage({ source, output: picture, filter: page.filter, marks: [], signature: null });
  return { page, codes };
}

export function LibraryProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const [scans, setScans] = useState<readonly Scan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Edits read the newest list from here, so two quick edits never undo each other.
  const latest = useRef<readonly Scan[]>([]);

  const show = useCallback((next: readonly Scan[]) => {
    latest.current = next;
    setScans(next);
  }, []);

  useEffect(() => {
    const open = async (): Promise<void> => {
      const saved = await disk.loadScans();
      show(saved);
      try {
        disk.clearLeftovers(saved.flatMap(picturesOf));
      } catch {
        // Spare files only take up room. The next start tries again.
      }
    };
    open().catch(() => setError("Your scans can't be opened right now. Close the app and open it again."));
  }, [show]);

  const value = useMemo<Library>(() => {
    const find = (id: string): Scan => {
      const scan = latest.current.find((item) => item.id === id);
      if (!scan) throw new Error("This scan was deleted.");
      return scan;
    };
    const save = async (scan: Scan): Promise<Scan> => {
      await disk.saveScan(scan);
      const others = latest.current.filter((item) => item.id !== scan.id);
      show([...others, scan].sort((a, b) => b.createdAt - a.createdAt));
      return scan;
    };
    const store = (scan: Omit<Scan, "changedAt"> & Partial<Scan>): Promise<Scan> => save({ ...scan, changedAt: nextChange(scan.changedAt ?? 0, Date.now()) });
    const drop = (scan: Scan): void => {
      show(latest.current.filter((item) => item.id !== scan.id));
      disk.deleteFiles(filesOf(scan.pages));
    };
    const swapPage = async (scanId: string, page: Page): Promise<void> => {
      const scan = find(scanId);
      const old = scan.pages.filter((item) => item.id === page.id);
      await store({ ...scan, pages: scan.pages.map((item) => (item.id === page.id ? page : item)) });
      const kept = filesOf([page]);
      disk.deleteFiles(filesOf(old).filter((name) => !kept.includes(name)));
    };
    const pageOf = (scanId: string, pageId: string): Page => {
      const page = find(scanId).pages.find((item) => item.id === pageId);
      if (!page) throw new Error("This page was deleted.");
      return page;
    };
    const redraw = async (scanId: string, page: Page): Promise<void> => {
      const { source, filter, marks, signature } = page;
      const picture = `${disk.newId()}.jpg`;
      await disk.renderPage({ source, output: picture, filter, marks, signature });
      await swapPage(scanId, { ...page, picture });
    };

    return {
      scans,
      error,
      busy,
      add: async (from, toScan) => {
        const pick = { camera: disk.takePages, photos: disk.pickPhotos, files: () => disk.pickFiles(askPassword, setBusy) }[from];
        const sources = await pick().catch((caught: unknown) => {
          setBusy(null);
          throw caught;
        });
        if (!sources.length) {
          setBusy(null);
          return null;
        }
        const made: { readonly page: Page; readonly codes: readonly Code[] }[] = [];
        try {
          // One page at a time keeps memory low on long scans.
          for (const source of sources) {
            setBusy(sources.length > 1 ? `Reading page ${made.length + 1} of ${sources.length}` : "Reading the page");
            made.push(await makePage(source, from === "files" ? "original" : "clean")); // files are clean already
          }
          const pages = made.map(({ page }) => page);
          const codes = made.flatMap((item) => item.codes);
          if (toScan) {
            const scan = find(toScan);
            const all = [...scan.pages, ...pages];
            // A long receipt often has its total on the second page.
            const receipt = scan.receipt?.total === null ? { ...scan.receipt, total: receiptOn(all).total } : scan.receipt;
            return await store({ ...scan, receipt, kind: scan.kind === "code" ? "document" : scan.kind, pages: all, codes: [...scan.codes, ...codes] });
          }
          const kind = guessKind(pages, codes);
          const now = new Date();
          return await store({ id: disk.newId(), kind, title: nameFor(kind, pages, now), createdAt: now.getTime(), pages, codes, receipt: kind === "receipt" ? receiptOn(pages) : null });
        } catch (caught) {
          disk.deleteFiles([...sources, ...filesOf(made.map(({ page }) => page))]);
          throw caught;
        } finally {
          setBusy(null);
        }
      },
      combine: async (id, otherId) => {
        const other = find(otherId);
        const pages: Page[] = [];
        try {
          for (const page of other.pages) pages.push({ ...page, id: disk.newId(), source: await disk.copyFile(page.source), picture: await disk.copyFile(page.picture) });
          const scan = find(id);
          await store({ ...scan, kind: scan.kind === "code" ? "document" : scan.kind, pages: [...scan.pages, ...pages], codes: [...scan.codes, ...other.codes] });
        } catch (caught) {
          disk.deleteFiles(filesOf(pages));
          throw caught;
        }
      },
      addCode: async (code) => {
        const now = new Date();
        return store({ id: disk.newId(), kind: "code", title: suggestTitle("code", [], now), createdAt: now.getTime(), pages: [], codes: [code], receipt: null });
      },
      change: async (id, edit) => {
        const next = { ...find(id), ...edit };
        await store(next.kind === "receipt" && !next.receipt ? { ...next, receipt: receiptOn(next.pages) } : next);
      },
      editPage: (scanId, pageId, edit) => redraw(scanId, { ...pageOf(scanId, pageId), ...edit }),
      turnPage: async (scanId, pageId) => {
        const page = pageOf(scanId, pageId);
        const source = `${disk.newId()}.jpg`;
        await disk.turnRight(page.source, source);
        const { width, height, words } = await disk.readPage(source);
        await redraw(scanId, { ...page, source, width, height, words, marks: page.marks.map(rotateBox), signature: page.signature && rotateSignature(page.signature) });
      },
      removePage: async (scanId, pageId) => {
        const scan = find(scanId);
        await store({ ...scan, pages: scan.pages.filter((page) => page.id !== pageId) });
        disk.deleteFiles(filesOf(scan.pages.filter((page) => page.id === pageId)));
      },
      remove: async (id) => {
        const scan = find(id);
        await disk.removeScan(id, nextChange(scan.changedAt, Date.now()));
        drop(scan);
      },
      syncWith: async (cloud) => {
        const deleted = await disk.loadDeleted();
        const had = new Set(latest.current.map(({ id }) => id));
        const now = (id: string): Scan | undefined => latest.current.find((item) => item.id === id);
        return sync(
          {
            entries: () => [...deleted, ...latest.current.map((scan) => ({ id: scan.id, changedAt: scan.changedAt, scan }))],
            hasPicture: disk.hasFile,
            // The person may have edited or deleted the scan while this was running. The next sync sorts that out.
            apply: async (scan) => {
              const old = now(scan.id);
              if (old ? old.changedAt >= scan.changedAt : had.has(scan.id)) return;
              await save(scan);
              const kept = filesOf(scan.pages);
              if (old) disk.deleteFiles(filesOf(old.pages).filter((name) => !kept.includes(name)));
            },
            forget: async (id, changedAt) => {
              const old = now(id);
              if (!old || old.changedAt >= changedAt) return;
              await disk.removeScan(id, changedAt);
              drop(old);
            },
          },
          cloud,
        );
      },
    };
  }, [scans, error, busy, show]);

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): Library {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("useLibrary needs a LibraryProvider above it.");
  return value;
}
