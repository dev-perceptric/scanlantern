// All scans, kept in memory and saved on the phone after each change.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { askBackupPassword, askPassword, problem, tell } from "@/components/dialogs";
import { foldOf, halves } from "./book";
import { guessKind } from "./detect";
import { codeTitle } from "./code";
import { contactOf, contactTitle } from "./contact";
import * as disk from "./disk";
import { useFolderLocks } from "./folder-locks";
import { isHidden } from "./folder-rules";
import { remindersFor, type Reminder } from "./identity";
import { isDone, MAX_TRIES, picturesIn, readPages, type Crop, type Intake } from "./intake";
import { rotateBox, rotateItem, shareableWords } from "./page";
import { phoneRegion, readReceipt, rowsOf } from "./receipt";
import { backupText, scansIn } from "./backup";
import { moveBox, turnCorners, WHOLE, widen } from "./shape";
import { copyName, foldersOf } from "./shelf";
import { nextChange, picturesOf, sync, type Cloud, type SyncResult } from "./sync";
import { nameFor } from "./title";
import type { Code, Corners, Page, Receipt, Scan, Word } from "./types";
import { expire, mergeScans, revise, withoutMoved, withoutPage, withoutTrace, withPage, withReplaced } from "./versions";

export type Source = "camera" | "photos" | "files";
type PageEdit = Partial<Pick<Page, "filter" | "marks" | "items">>;

type ScanEdit = Partial<Pick<Scan, "title" | "kind" | "pages" | "receipt" | "contact" | "expiry" | "folder" | "favorite">>;

interface Library {
  /** Null while the list is loading. */
  readonly scans: readonly Scan[] | null;
  /** Scans that can still come back. */
  readonly deleted: readonly Scan[];
  readonly error: string | null;
  /** What the app is doing with new pages, or null. */
  readonly busy: string | null;
  /** Adds pages from the camera, photos or files. Returns the scan they went to, or null when nothing was added. */
  readonly add: (from: Source, toScan?: string, instead?: string) => Promise<Scan | null>;
  /** Copies another scan's pages to the end of this one. */
  readonly combine: (id: string, otherId: string) => Promise<void>;
  /** Makes one new scan of several, in this order. The others stay as they are. */
  readonly merge: (ids: readonly string[]) => Promise<Scan>;
  readonly duplicate: (id: string) => Promise<Scan>;
  /** Moves pages to another scan, or to a new one. Returns where they went. */
  readonly movePages: (id: string, pageIds: readonly string[], toScan: string | null) => Promise<Scan>;
  /** Gives every page after the first its own scan. */
  readonly splitPages: (id: string) => Promise<void>;
  readonly removePages: (id: string, pageIds: readonly string[]) => Promise<void>;
  readonly addCode: (code: Code) => Promise<Scan>;
  readonly change: (id: string, edit: ScanEdit) => Promise<void>;
  /** Goes back to a name made from what can be seen on the pages. */
  readonly nameAgain: (id: string) => Promise<void>;
  readonly editPage: (scanId: string, pageId: string, edit: PageEdit) => Promise<void>;
  readonly turnPage: (scanId: string, pageId: string) => Promise<void>;
  /** Cuts the page out of its whole photo again. */
  readonly cropPage: (scanId: string, pageId: string, corners: Corners) => Promise<void>;
  /** Saves corrected words. */
  readonly retype: (scanId: string, pageId: string, words: readonly Word[]) => Promise<void>;
  /** Deleted scans and pages can come back for a while. */
  readonly removePage: (scanId: string, pageId: string) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  readonly restorePage: (scanId: string, pageId: string) => Promise<void>;
  readonly restore: (id: string) => Promise<void>;
  /** Deletes for good. */
  readonly erasePage: (scanId: string, pageId: string) => Promise<void>;
  readonly erase: (id: string) => Promise<void>;
  readonly eraseAll: () => Promise<void>;
  readonly backUp: (password: string) => Promise<void>;
  /** Returns how many scans came back, or null when the person changed their mind. */
  readonly restoreBackup: () => Promise<number | null>;
  /** Opens files that another app handed over. Null when there was nothing to open. */
  readonly addFiles: (uris: readonly string[]) => Promise<Scan | null>;
  /** Cuts a photo of an open book into its two pages. */
  readonly splitPage: (scanId: string, pageId: string) => Promise<void>;
  /** The person looked at a blurry page and is fine with it. */
  readonly keepPage: (scanId: string, pageId: string) => Promise<void>;
  /** Every folder with a scan in it, also locked ones. */
  readonly folders: readonly string[];
  /** The locked folder a scan is in, or null when it can be shown. */
  readonly hiddenIn: (id: string) => string | null;
  /** For IDs that run out, also those in locked folders. Null while the scans load. */
  readonly reminders: readonly Reminder[] | null;
  readonly syncWith: (cloud: Cloud) => Promise<SyncResult>;
}

const LibraryContext = createContext<Library | null>(null);

const receiptOn = (pages: readonly Page[]): Receipt => readReceipt(pages.flatMap((page) => rowsOf(shareableWords(page))), phoneRegion(), new Date());
const newScan = (kind: Scan["kind"], pages: readonly Page[], codes: readonly Code[], receipt: Receipt | null, at: Date): Scan => ({ id: disk.newId(), kind, title: nameFor(kind, pages, at), named: false, createdAt: at.getTime(), changedAt: at.getTime(), stamps: {}, deletedAt: null, pages, deletedPages: [], gonePages: [], codes, receipt, contact: null, expiry: null, folder: null, favorite: false });
const grownKind = ({ kind }: Scan): Scan["kind"] => (kind === "code" ? "document" : kind);

/** What a page starts with. */
const fresh = (source: string, picture: string, filter: Page["filter"], crop: Crop | undefined) => ({ id: disk.newId(), source, original: crop?.original ?? null, corners: crop?.corners ?? null, picture, filter, marks: [], items: [], changedAt: Date.now(), was: [], wordsAt: 0 }) as const;

async function makePage(source: string, filter: Page["filter"], crop?: Crop): Promise<Page> {
  const read = await disk.readPage(source);
  const picture = `${disk.newId()}.jpg`;
  await disk.renderPage({ source, output: picture, filter, marks: [], items: [] });
  return { ...fresh(source, picture, filter, crop), ...read };
}

async function plainPage(source: string, crop?: Crop): Promise<Page> {
  const size = await disk.sizeOf(source);
  return { ...fresh(source, await disk.copyFile(source), "original", crop), words: [], codes: [], ...size };
}

/** A copy with its own pictures, because each scan deletes its own. */
async function copyPages(pages: readonly Page[]): Promise<readonly Page[]> {
  const copies: Page[] = [];
  try {
    for (const page of pages) copies.push({ ...page, id: disk.newId(), source: await disk.copyFile(page.source), original: page.original && (await disk.copyFile(page.original)), picture: await disk.copyFile(page.picture), was: [] });
    return copies;
  } catch (caught) {
    discard(picturesOf({ pages: copies, deletedPages: [] }));
    throw caught;
  }
}

/** Deletes pictures nothing uses. When it fails they only take up room, and the next start tries again. */
function discard(names: readonly string[]): void {
  try {
    disk.deleteFiles(names);
  } catch {
    // See above.
  }
}

/** Cropping rounds to whole dots, so black boxes grow a little. */
const MARK_EDGE = 0.004;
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
    const renamed = (scan: Scan): Scan => {
      if (scan.named) return scan;
      const typed = scan.kind === "card" && scan.contact ? contactTitle(contactOf(scan)) : scan.kind === "code" && scan.codes.length ? codeTitle(scan.codes[0]) : null;
      return { ...scan, title: typed ?? nameFor(scan.kind, scan.pages, new Date(scan.createdAt)) };
    };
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
      const { source, filter, marks, items } = page;
      const picture = `${disk.newId()}.jpg`;
      await disk.renderPage({ source, output: picture, filter, marks, items });
      await edit(scanId, (scan) => {
        const old = scan.pages.find(({ id }) => id === page.id);
        const next = { ...scan, pages: scan.pages.map((item) => (item.id === page.id ? { ...page, picture } : item)) };
        return old?.marks === marks && old.words === page.words ? next : renamed(next);
      });
    };

    /** Cuts a page out of its photo another way, with everything on it moved along. Its picture still has to be drawn. */
    const recut = async (page: Page, corners: Corners, original: string): Promise<Page> => {
      const source = `${disk.newId()}.jpg`;
      await disk.cropPage(original, corners, source);
      const read = await disk.readPage(source);
      const from = page.corners ?? WHOLE;
      const shifted = <T extends Page["words"][number] | Page["marks"][number]>(box: T, grow = 0): readonly T[] => {
        const place = moveBox(box, from, corners);
        return place ? [{ ...box, ...(grow ? widen(place, grow) : place) }] : [];
      };
      return {
        ...page,
        ...read,
        source,
        original,
        corners,
        words: page.wordsAt ? page.words.flatMap((word) => shifted(word)) : read.words,
        marks: page.marks.flatMap((mark) => shifted(mark, MARK_EDGE)),
        items: page.items.flatMap((item) => {
          const box = moveBox(item.box, from, corners);
          return box ? [{ ...item, box }] : [];
        }),
      };
    };

    const movePages = async (id: string, pageIds: readonly string[], toScan: string | null): Promise<Scan> => {
      const scan = find(id);
      const moving = scan.pages.filter((page) => pageIds.includes(page.id));
      const pages = await copyPages(moving);
      // The pages are saved in their new place before they leave the old one.
      const target = toScan ? await edit(toScan, (old) => ({ ...old, kind: grownKind(old), pages: [...old.pages, ...pages] })) : await save({ ...newScan(scan.kind === "code" ? "document" : scan.kind, pages, [], scan.kind === "receipt" ? receiptOn(pages) : null, new Date()), folder: scan.folder });
      await edit(id, (old) => (moving.length === old.pages.length ? { ...old, deletedAt: Date.now() } : renamed(withoutMoved(old, moving.map((page) => page.id)))));
      return target;
    };

    /** Reads new pages and puts them in a scan. Until that worked, they stay written down. */
    const finish = async (intake: Intake, failed: number): Promise<Scan> => {
      const { files, crops, filter, toScan, instead } = intake;
      let made: readonly Page[] = [];
      try {
        await disk.saveIntake({ ...intake, tries: intake.tries + 1 });
        await disk.settle(files);
        const crop = (source: string): Crop | undefined => crops[source];
        const { pages, lost } = await readPages(files, {
          read: (source) => (intake.tries >= MAX_TRIES ? plainPage(source, crop(source)) : makePage(source, filter, crop(source))),
          plain: (source) => plainPage(source, crop(source)),
          onPage: (number) => setBusy(files.length > 1 ? `Reading page ${number} of ${files.length}` : "Reading the page"),
        });
        made = pages;
        if (!pages.length) {
          await disk.dropIntake(intake.id);
          discard(picturesIn(intake));
          throw new Error("These pages can't be opened. Try scanning them again.");
        }
        const target = latest.current.find(({ id, deletedAt }) => id === toScan && deletedAt === null);
        const kind = guessKind(pages, pages.flatMap(({ codes }) => codes));
        const scan = target
          ? await edit(target.id, (old) => {
              const grown = instead === null ? { ...old, pages: [...old.pages, ...pages] } : withReplaced(old, instead, pages, Date.now());
              const next = grown.pages;
              // A long receipt often has its total on the second page.
              const receipt = old.receipt?.total === null ? { ...old.receipt, total: receiptOn(next).total } : old.receipt;
              return { ...grown, receipt, kind: grownKind(old) };
            })
          : await save(newScan(kind, pages, [], kind === "receipt" ? receiptOn(pages) : null, new Date(intake.at)));
        await disk.dropIntake(intake.id).catch(() => undefined); // the next start sees that it's done
        discard(lost.flatMap((source) => [source, crops[source]?.original ?? source]));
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

    /** Lets the person pick something, and makes a scan of it. */
    const bring = async (pick: () => Promise<disk.Picked>, where: Pick<Intake, "filter" | "toScan" | "instead">): Promise<Scan | null> => {
      const { files, crops, failed } = await pick().catch((caught: unknown) => {
        setBusy(null);
        throw caught;
      });
      if (files.length) return finish({ id: disk.newId(), files, crops, ...where, tries: 0, at: Date.now() }, failed);
      setBusy(null);
      return null;
    };

    const open = async (): Promise<void> => {
      const saved = await disk.loadScans();
      const intakes = await disk.loadIntakes();
      show(saved);
      try {
        disk.clearLeftovers([...saved.flatMap(picturesOf), ...intakes.flatMap(picturesIn)]);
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
      add: async (from: Source, toScan?: string, instead?: string): Promise<Scan | null> => {
        const pick = { camera: disk.takePages, photos: disk.pickPhotos, files: () => disk.pickFiles(askPassword, setBusy) }[from];
        return bring(pick, { filter: from === "files" ? "original" : "clean", toScan: toScan ?? null, instead: instead ?? null }); // files are clean already
      },
      addFiles: (uris: readonly string[]): Promise<Scan | null> => bring(() => disk.openFiles(uris.map((uri) => ({ uri })), askPassword, setBusy), { filter: "original", toScan: null, instead: null }),
      combine: async (id: string, otherId: string): Promise<void> => {
        const other = find(otherId);
        const pages = await copyPages(other.pages);
        await edit(id, (scan) => ({ ...scan, kind: grownKind(scan), pages: [...scan.pages, ...pages], codes: [...scan.codes, ...other.codes] }));
      },
      merge: async (ids: readonly string[]): Promise<Scan> => {
        const scans = ids.map(find);
        const pages = await copyPages(scans.flatMap(({ pages: own }) => own));
        const kind = scans.every((scan) => scan.kind === scans[0].kind) && scans[0].kind === "id" ? "id" : "document";
        return save({ ...newScan(kind, pages, scans.flatMap(({ codes }) => codes), null, new Date()), folder: scans.every(({ folder }) => folder === scans[0].folder) ? scans[0].folder : null });
      },
      duplicate: async (id: string): Promise<Scan> => {
        const scan = find(id);
        const at = Date.now();
        return save({ ...scan, id: disk.newId(), title: copyName(scan.title, latest.current.map(({ title }) => title)), named: true, createdAt: at, changedAt: at, stamps: {}, pages: await copyPages(scan.pages), deletedPages: [], gonePages: [], receipt: scan.receipt && { ...scan.receipt, counted: true }, favorite: false });
      },
      movePages,
      splitPages: async (id: string): Promise<void> => {
        for (const page of find(id).pages.slice(1)) await movePages(id, [page.id], null);
      },
      removePages: async (id: string, pageIds: readonly string[]): Promise<void> => void (await edit(id, (scan) => renamed(pageIds.reduce((left, pageId) => withoutPage(left, pageId, Date.now()), scan)))),
      addCode: (code: Code): Promise<Scan> => save(renamed(newScan("code", [], [code], null, new Date()))),
      change: async (id: string, change: ScanEdit): Promise<void> => {
        await edit(id, (scan) => {
          const next = { ...scan, ...change, named: scan.named || change.title !== undefined };
          const filled = next.kind === "receipt" && !next.receipt ? { ...next, receipt: receiptOn(next.pages) } : next;
          return next.kind === scan.kind && next.contact === scan.contact ? filled : renamed(filled);
        });
      },
      nameAgain: async (id: string): Promise<void> => void (await edit(id, (scan) => renamed({ ...scan, named: false }))),
      editPage: (scanId: string, pageId: string, change: PageEdit): Promise<void> => redraw(scanId, { ...pageOf(scanId, pageId), ...change }),
      turnPage: async (scanId: string, pageId: string): Promise<void> => {
        const page = pageOf(scanId, pageId);
        const source = `${disk.newId()}.jpg`;
        await disk.turnRight(page.source, source);
        const original = page.original && `${disk.newId()}.jpg`;
        if (page.original && original) await disk.turnRight(page.original, original);
        const read = await disk.readPage(source);
        // Words the person corrected are kept. Others are read again, since a page that was upside down reads better now.
        const words = page.wordsAt ? page.words.map((word) => ({ ...word, ...rotateBox(word) })) : read.words;
        await redraw(scanId, { ...page, source, original, corners: page.corners && turnCorners(page.corners), width: read.width, height: read.height, words, codes: page.codes.map((code) => ({ ...code, ...rotateBox(code) })), marks: page.marks.map(rotateBox), items: page.items.map(rotateItem) });
      },
      cropPage: async (scanId: string, pageId: string, corners: Corners): Promise<void> => {
        const page = pageOf(scanId, pageId);
        await redraw(scanId, await recut(page, corners, page.original ?? page.source));
      },
      keepPage: async (scanId: string, pageId: string): Promise<void> => void (await edit(scanId, (scan) => ({ ...scan, pages: scan.pages.map((page) => (page.id === pageId ? { ...page, blurry: false } : page)) }))),
      splitPage: async (scanId: string, pageId: string): Promise<void> => {
        const page = pageOf(scanId, pageId);
        const [left, right] = halves(page.corners ?? WHOLE, foldOf(shareableWords(page)));
        const original = page.original ?? page.source;
        // Each page deletes its own pictures, so the second one gets its own copy of the photo.
        const parts = [await recut(page, left, original), { ...(await recut(page, right, await disk.copyFile(original))), id: disk.newId(), was: [] }];
        const pages: Page[] = [];
        for (const part of parts) {
          const picture = `${disk.newId()}.jpg`;
          await disk.renderPage({ source: part.source, output: picture, filter: part.filter, marks: part.marks, items: part.items });
          pages.push({ ...part, picture, changedAt: Date.now() });
        }
        await edit(scanId, (scan) => renamed({ ...scan, pages: scan.pages.flatMap((item) => (item.id === pageId ? pages : [item])) }));
      },
      retype: async (scanId: string, pageId: string, words: readonly Word[]): Promise<void> => void (await edit(scanId, (scan) => renamed({ ...scan, pages: scan.pages.map((page) => (page.id === pageId ? { ...page, words, wordsAt: nextChange(page.wordsAt, Date.now()) } : page)) }))),
      removePage: async (scanId: string, pageId: string): Promise<void> => void (await edit(scanId, (scan) => withoutPage(scan, pageId, Date.now()))),
      remove: async (id: string): Promise<void> => void (await edit(id, (scan) => ({ ...scan, deletedAt: Date.now() }))),
      restorePage: async (scanId: string, pageId: string): Promise<void> => void (await edit(scanId, (scan) => withPage(scan, pageId))),
      restore: async (id: string): Promise<void> => void (await edit(id, (scan) => ({ ...scan, deletedAt: null }))),
      erasePage: async (scanId: string, pageId: string): Promise<void> => void (await edit(scanId, (scan) => withoutTrace(scan, [pageId]))),
      erase,
      eraseAll: async (): Promise<void> => {
        for (const { id } of [...latest.current]) await erase(id);
        for (const { id } of await disk.loadIntakes()) await disk.dropIntake(id);
        await disk.saveKept("signatures", "[]");
        disk.clearLeftovers([]);
      },
      backUp: async (password: string): Promise<void> => {
        const scans = latest.current.filter(({ deletedAt }) => deletedAt === null);
        await disk.shareBackup(`ScanLantern backup ${new Date().toISOString().slice(0, 10)}`, backupText(scans), [...new Set(scans.flatMap(picturesOf))], password);
      },
      restoreBackup: async (): Promise<number | null> => {
        const backup = await disk.openBackup(askBackupPassword);
        if (!backup) return null;
        try {
          const scans = scansIn(backup.list);
          for (const scan of scans) {
            const here = latest.current.find(({ id }) => id === scan.id);
            for (const picture of picturesOf(scan)) await backup.take(picture);
            // A scan that was deleted since then comes back, and newer edits stay.
            const merged = here ? mergeScans(here, scan) : scan;
            await save(revise(merged, { ...merged, deletedAt: null }, nextChange(merged.changedAt, Date.now())));
          }
          return scans.length;
        } finally {
          backup.close();
        }
      },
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

  const { locked, open } = useFolderLocks();
  const value = useMemo<Library>(() => {
    const { open: _open, ...rest } = actions;
    const kept = all?.filter(({ deletedAt }) => deletedAt === null) ?? null;
    const shown = (scan: Scan): boolean => !isHidden(scan, locked, open);
    return {
      scans: kept?.filter(shown) ?? null,
      deleted: all?.filter((scan) => scan.deletedAt !== null && shown(scan)) ?? [],
      folders: foldersOf(kept ?? []),
      hiddenIn: (id) => kept?.find((scan) => scan.id === id && !shown(scan))?.folder ?? null,
      reminders: kept && remindersFor(kept, new Date()),
      error,
      busy,
      ...rest,
    };
  }, [actions, all, error, busy, locked, open]);

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): Library {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("useLibrary needs a LibraryProvider above it.");
  return value;
}
