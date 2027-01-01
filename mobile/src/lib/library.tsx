// All scans, kept in memory and saved on the phone after each change.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { askPassword, problem, tell } from "@/components/dialogs";
import { guessKind } from "./detect";
import * as disk from "./disk";
import { isDone, MAX_TRIES, readPages, type Intake } from "./intake";
import { rotateBox, rotateSignature, shareableWords } from "./page";
import { phoneRegion, readReceipt, rowsOf } from "./receipt";
import { nextChange, picturesOf, sync, type Cloud, type SyncResult } from "./sync";
import { nameFor } from "./title";
import type { Code, Page, Receipt, Scan } from "./types";
import { expire, revise, withoutPage, withoutTrace, withPage } from "./versions";

export type Source = "camera" | "photos" | "files";
type PageEdit = Partial<Pick<Page, "filter" | "marks" | "signature">>;

type ScanEdit = Partial<Pick<Scan, "title" | "kind" | "pages" | "receipt">>;

interface Library {
  /** Null while the list is loading. */
  readonly scans: readonly Scan[] | null;
  /** Scans that can still come back. */
  readonly deleted: readonly Scan[];
  readonly error: string | null;
  /** What the app is doing with new pages, or null. */
  readonly busy: string | null;
  /** Adds pages from the camera, photos or files. Returns the scan they went to, or null when nothing was added. */
  readonly add: (from: Source, toScan?: string) => Promise<Scan | null>;
  /** Copies another scan's pages to the end of this one. */
  readonly combine: (id: string, otherId: string) => Promise<void>;
  readonly addCode: (code: Code) => Promise<Scan>;
  readonly change: (id: string, edit: ScanEdit) => Promise<void>;
  /** Goes back to a name made from what can be seen on the pages. */
  readonly nameAgain: (id: string) => Promise<void>;
  readonly editPage: (scanId: string, pageId: string, edit: PageEdit) => Promise<void>;
  readonly turnPage: (scanId: string, pageId: string) => Promise<void>;
  /** Deleted scans and pages can come back for a while. */
  readonly removePage: (scanId: string, pageId: string) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  readonly restorePage: (scanId: string, pageId: string) => Promise<void>;
  readonly restore: (id: string) => Promise<void>;
  /** Deletes for good. */
  readonly erasePage: (scanId: string, pageId: string) => Promise<void>;
  readonly erase: (id: string) => Promise<void>;
  readonly syncWith: (cloud: Cloud) => Promise<SyncResult>;
}

const LibraryContext = createContext<Library | null>(null);

const receiptOn = (pages: readonly Page[]): Receipt => readReceipt(pages.flatMap((page) => rowsOf(shareableWords(page))), phoneRegion(), new Date());
const newScan = (kind: Scan["kind"], pages: readonly Page[], codes: readonly Code[], receipt: Receipt | null, at: Date): Scan => ({ id: disk.newId(), kind, title: nameFor(kind, pages, at), named: false, createdAt: at.getTime(), changedAt: at.getTime(), stamps: {}, deletedAt: null, pages, deletedPages: [], gonePages: [], codes, receipt });
const grownKind = ({ kind }: Scan): Scan["kind"] => (kind === "code" ? "document" : kind);

async function makePage(source: string, filter: Page["filter"]): Promise<Page> {
  const read = await disk.readPage(source);
  const picture = `${disk.newId()}.jpg`;
  await disk.renderPage({ source, output: picture, filter, marks: [], signature: null });
  return { id: disk.newId(), source, picture, filter, marks: [], signature: null, changedAt: Date.now(), was: [], ...read };
}

async function plainPage(source: string): Promise<Page> {
  const size = await disk.sizeOf(source);
  return { id: disk.newId(), source, picture: await disk.copyFile(source), filter: "original", marks: [], signature: null, changedAt: Date.now(), was: [], words: [], codes: [], ...size };
}

/** Deletes pictures nothing uses. When it fails they only take up room, and the next start tries again. */
function discard(names: readonly string[]): void {
  try {
    disk.deleteFiles(names);
  } catch {
    // See above.
  }
}

const SAFE = "Your pages are safe on this iPhone. Close ScanLantern and open it again to finish.";
const lostText = (count: number): string => `${count === 1 ? "One page or picture couldn't be opened, so it was left out." : `${count} pages or pictures couldn't be opened, so they were left out.`} Everything else is here.`;

export function LibraryProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const [all, setAll] = useState<readonly Scan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Edits read the newest list from here, so two quick edits never undo each other.
  const latest = useRef<readonly Scan[]>([]);

  const actions = useMemo(() => {
    const show = (next: readonly Scan[]): void => {
      latest.current = next;
      setAll(next);
    };
    const find = (id: string): Scan => {
      const scan = latest.current.find((item) => item.id === id);
      if (!scan) throw new Error("This scan was deleted.");
      return scan;
    };
    /** Saves a scan as it is, and clears the pictures it no longer uses. */
    const save = async (scan: Scan): Promise<Scan> => {
      await disk.saveScan(scan);
      const old = latest.current.find((item) => item.id === scan.id);
      show([...latest.current.filter((item) => item.id !== scan.id), scan].sort((a, b) => b.createdAt - a.createdAt));
      const used = picturesOf(scan);
      if (old) discard(picturesOf(old).filter((name) => !used.includes(name)));
      return scan;
    };
    /** Saves an edit. A name the app chose follows what can be seen on the pages. */
    const edit = (id: string, change: (scan: Scan) => Scan): Promise<Scan> => {
      const scan = find(id);
      return save(revise(scan, change(scan), nextChange(scan.changedAt, Date.now())));
    };
    const renamed = (scan: Scan): Scan => (scan.named ? scan : { ...scan, title: nameFor(scan.kind, scan.pages, new Date(scan.createdAt)) });
    const drop = (scan: Scan): void => {
      show(latest.current.filter((item) => item.id !== scan.id));
      discard(picturesOf(scan));
    };
    const erase = async (id: string): Promise<void> => {
      const scan = find(id);
      await disk.removeScan(id, nextChange(scan.changedAt, Date.now()));
      drop(scan);
    };
    /** Clears what was deleted too long ago to come back. */
    const sweep = async (): Promise<void> => {
      for (const scan of latest.current) {
        const left = expire(scan, Date.now());
        if (!left) await erase(scan.id);
        else if (left !== scan) await edit(scan.id, () => left);
      }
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
      await edit(scanId, (scan) => {
        const old = scan.pages.find(({ id }) => id === page.id);
        const next = { ...scan, pages: scan.pages.map((item) => (item.id === page.id ? { ...page, picture } : item)) };
        return old?.marks === marks ? next : renamed(next);
      });
    };

    /** Reads new pages and puts them in a scan. Until that worked, they stay written down. */
    const finish = async (intake: Intake, failed: number): Promise<Scan> => {
      const { files, filter, toScan } = intake;
      let made: readonly Page[] = [];
      try {
        await disk.saveIntake({ ...intake, tries: intake.tries + 1 });
        await disk.settle(files);
        const { pages, lost } = await readPages(files, {
          read: (source) => (intake.tries >= MAX_TRIES ? plainPage(source) : makePage(source, filter)),
          plain: plainPage,
          onPage: (number) => setBusy(files.length > 1 ? `Reading page ${number} of ${files.length}` : "Reading the page"),
        });
        made = pages;
        if (!pages.length) {
          await disk.dropIntake(intake.id);
          discard(files);
          throw new Error("These pages can't be opened. Try scanning them again.");
        }
        const target = latest.current.find(({ id, deletedAt }) => id === toScan && deletedAt === null);
        const kind = guessKind(pages, pages.flatMap(({ codes }) => codes));
        const scan = target
          ? await edit(target.id, (old) => {
              const next = [...old.pages, ...pages];
              // A long receipt often has its total on the second page.
              const receipt = old.receipt?.total === null ? { ...old.receipt, total: receiptOn(next).total } : old.receipt;
              return { ...old, receipt, kind: grownKind(old), pages: next };
            })
          : await save(newScan(kind, pages, [], kind === "receipt" ? receiptOn(pages) : null, new Date(intake.at)));
        await disk.dropIntake(intake.id).catch(() => undefined); // the next start sees that it's done
        discard(lost);
        if (failed + lost.length) tell("Some pages were left out", lostText(failed + lost.length));
        return scan;
      } catch (caught) {
        if (!made.length) throw caught;
        discard(made.map(({ picture }) => picture));
        throw new Error(SAFE);
      } finally {
        setBusy(null);
      }
    };

    const open = async (): Promise<void> => {
      const saved = await disk.loadScans();
      const intakes = await disk.loadIntakes();
      show(saved);
      try {
        disk.clearLeftovers([...saved.flatMap(picturesOf), ...intakes.flatMap(({ files }) => files)]);
      } catch {
        // Spare files only take up room. The next start tries again.
      }
      await sweep().catch(() => undefined);
      for (const intake of intakes) {
        if (isDone(intake, latest.current)) await disk.dropIntake(intake.id).catch(() => undefined);
        else await finish(intake, 0).catch((caught: unknown) => problem("Your last scan isn't finished", caught));
      }
    };

    return {
      open,
      add: async (from: Source, toScan?: string): Promise<Scan | null> => {
        const pick = { camera: disk.takePages, photos: disk.pickPhotos, files: () => disk.pickFiles(askPassword, setBusy) }[from];
        const { files, failed } = await pick().catch((caught: unknown) => {
          setBusy(null);
          throw caught;
        });
        if (files.length) return finish({ id: disk.newId(), files, filter: from === "files" ? "original" : "clean", toScan: toScan ?? null, tries: 0, at: Date.now() }, failed); // files are clean already
        setBusy(null);
        return null;
      },
      combine: async (id: string, otherId: string): Promise<void> => {
        const other = find(otherId);
        const pages: Page[] = [];
        try {
          for (const page of other.pages) pages.push({ ...page, id: disk.newId(), source: await disk.copyFile(page.source), picture: await disk.copyFile(page.picture), was: [] });
          await edit(id, (scan) => ({ ...scan, kind: grownKind(scan), pages: [...scan.pages, ...pages], codes: [...scan.codes, ...other.codes] }));
        } catch (caught) {
          discard(picturesOf({ pages, deletedPages: [] }));
          throw caught;
        }
      },
      addCode: (code: Code): Promise<Scan> => save(newScan("code", [], [code], null, new Date())),
      change: async (id: string, change: ScanEdit): Promise<void> => {
        await edit(id, (scan) => {
          const next = { ...scan, ...change, named: scan.named || change.title !== undefined };
          const filled = next.kind === "receipt" && !next.receipt ? { ...next, receipt: receiptOn(next.pages) } : next;
          return next.kind === scan.kind ? filled : renamed(filled);
        });
      },
      nameAgain: async (id: string): Promise<void> => void (await edit(id, (scan) => renamed({ ...scan, named: false }))),
      editPage: (scanId: string, pageId: string, change: PageEdit): Promise<void> => redraw(scanId, { ...pageOf(scanId, pageId), ...change }),
      turnPage: async (scanId: string, pageId: string): Promise<void> => {
        const page = pageOf(scanId, pageId);
        const source = `${disk.newId()}.jpg`;
        await disk.turnRight(page.source, source);
        const { width, height, words } = await disk.readPage(source);
        await redraw(scanId, { ...page, source, width, height, words, codes: page.codes.map((code) => ({ ...code, ...rotateBox(code) })), marks: page.marks.map(rotateBox), signature: page.signature && rotateSignature(page.signature) });
      },
      removePage: async (scanId: string, pageId: string): Promise<void> => void (await edit(scanId, (scan) => withoutPage(scan, pageId, Date.now()))),
      remove: async (id: string): Promise<void> => void (await edit(id, (scan) => ({ ...scan, deletedAt: Date.now() }))),
      restorePage: async (scanId: string, pageId: string): Promise<void> => void (await edit(scanId, (scan) => withPage(scan, pageId))),
      restore: async (id: string): Promise<void> => void (await edit(id, (scan) => ({ ...scan, deletedAt: null }))),
      erasePage: async (scanId: string, pageId: string): Promise<void> => void (await edit(scanId, (scan) => withoutTrace(scan, [pageId]))),
      erase,
      syncWith: async (cloud: Cloud): Promise<SyncResult> => {
        const gone = await disk.loadDeleted();
        const had = new Set(latest.current.map(({ id }) => id));
        const now = (id: string): Scan | undefined => latest.current.find((item) => item.id === id);
        const result = await sync(
          {
            entries: () => [...gone, ...latest.current.map((scan) => ({ id: scan.id, changedAt: scan.changedAt, scan }))],
            hasPicture: disk.hasFile,
            // The person may have edited or deleted the scan while this was running. The next sync sorts that out.
            apply: async (scan) => {
              const old = now(scan.id);
              if (old ? old.changedAt >= scan.changedAt : had.has(scan.id)) return;
              await save(scan);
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
        await sweep();
        return result;
      },
    };
  }, []);

  useEffect(() => {
    actions.open().catch(() => setError("Your scans can't be opened right now. Close the app and open it again."));
  }, [actions]);

  const value = useMemo<Library>(() => {
    const { open: _open, ...rest } = actions;
    return { scans: all?.filter(({ deletedAt }) => deletedAt === null) ?? null, deleted: all?.filter(({ deletedAt }) => deletedAt !== null) ?? [], error, busy, ...rest };
  }, [actions, all, error, busy]);

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): Library {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("useLibrary needs a LibraryProvider above it.");
  return value;
}
