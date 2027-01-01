// The history of a scan: what changed when, what was deleted, and how the versions of two phones become one. No React Native here, so tests can run it.
import { PARTS, type DeletedPage, type Page, type Part, type Scan } from "./types";

const DAY_MS = 86_400_000;
/** How long deleted scans and pages can come back. */
export const KEEP_DAYS = 30;
/** Enough earlier pictures to recognize another phone's version of a page. */
const MAX_HISTORY = 60;

export type Content = Omit<Scan, "changedAt" | "stamps">;
type Shelved = Page & Partial<Pick<DeletedPage, "deletedAt" | "place" | "version">>;

const idsOf = (pages: readonly Page[]): readonly string[] => pages.map(({ id }) => id);

/** The same text for the same content, whatever order its fields are in. */
const textFor = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) => (typeof item === "object" && item !== null && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1))) : item)) ?? "";

export const sameScan = (a: Scan, b: Scan): boolean => textFor({ ...a, changedAt: 0 }) === textFor({ ...b, changedAt: 0 });

/** True when pages both versions have are in another order. Adding or deleting a page isn't a new order. */
function reordered(old: Content, next: Content): boolean {
  const before = idsOf(old.pages).filter((id) => idsOf(next.pages).includes(id));
  return before.join() !== idsOf(next.pages).filter((id) => before.includes(id)).join();
}

/** Marks what an edit changed, and when. */
export function revise(old: Scan, next: Content, at: number): Scan {
  const changed: Readonly<Record<Part, boolean>> = {
    title: old.title !== next.title || old.named !== next.named,
    kind: old.kind !== next.kind,
    receipt: textFor(old.receipt) !== textFor(next.receipt),
    contact: textFor(old.contact) !== textFor(next.contact),
    expiry: textFor(old.expiry) !== textFor(next.expiry),
    folder: old.folder !== next.folder,
    favorite: old.favorite !== next.favorite,
    deletedAt: old.deletedAt !== next.deletedAt,
    order: reordered(old, next),
  };
  const before = new Map<string, Shelved>([...old.pages, ...old.deletedPages].map((page) => [page.id, page]));
  const dated = <T extends Shelved>(page: T): T => {
    const was = before.get(page.id);
    if (!was) return { ...page, changedAt: at };
    if (was.picture !== page.picture) return { ...page, changedAt: at, was: [...was.was, was.picture].slice(-MAX_HISTORY) };
    return was.deletedAt === page.deletedAt && was.wordsAt === page.wordsAt ? page : { ...page, changedAt: at };
  };
  return { ...next, changedAt: at, stamps: { ...old.stamps, ...Object.fromEntries(PARTS.filter((part) => changed[part]).map((part) => [part, at])) }, pages: next.pages.map(dated), deletedPages: next.deletedPages.map(dated) };
}

/** Moves a page to Recently deleted. */
export function withoutPage(scan: Scan, id: string, at: number): Scan {
  const place = scan.pages.findIndex((page) => page.id === id);
  if (place < 0) return scan;
  return { ...scan, pages: scan.pages.filter((page) => page.id !== id), deletedPages: [...scan.deletedPages, { ...scan.pages[place], deletedAt: at, place }] };
}

function alive({ deletedAt: _deletedAt, place: _place, version: _version, ...page }: Shelved): Page {
  return page;
}

/** Puts a deleted page back where it was. */
export function withPage(scan: Scan, id: string): Scan {
  const page = scan.deletedPages.find((item) => item.id === id);
  if (!page) return scan;
  return { ...scan, pages: [...scan.pages.slice(0, page.place), alive(page), ...scan.pages.slice(page.place)], deletedPages: scan.deletedPages.filter((item) => item.id !== id) };
}

/** Takes pages out that now live in another scan. */
export const withoutMoved = (scan: Scan, ids: readonly string[]): Scan => ({ ...scan, pages: scan.pages.filter(({ id }) => !ids.includes(id)), gonePages: [...new Set([...scan.gonePages, ...ids])].sort() });

/** Puts new pages where an old one was. The old one goes to Recently deleted. */
export function withReplaced(scan: Scan, id: string, pages: readonly Page[], at: number): Scan {
  const place = scan.pages.findIndex((page) => page.id === id);
  if (place < 0) return { ...scan, pages: [...scan.pages, ...pages] };
  const left = withoutPage(scan, id, at);
  return { ...left, pages: [...left.pages.slice(0, place), ...pages, ...left.pages.slice(place)] };
}

/** Removes a deleted page for good. */
export const withoutTrace = (scan: Scan, ids: readonly string[]): Scan => ({ ...scan, deletedPages: scan.deletedPages.filter(({ id }) => !ids.includes(id)), gonePages: [...new Set([...scan.gonePages, ...ids])].sort() });

const isOld = (deletedAt: number, now: number): boolean => now - deletedAt > KEEP_DAYS * DAY_MS;

export const daysLeft = (deletedAt: number, now: number): number => Math.max(0, Math.ceil(KEEP_DAYS - (now - deletedAt) / DAY_MS));

/** The scan without pages whose time is up, or null when the whole scan's time is up. */
export function expire(scan: Scan, now: number): Scan | null {
  if (scan.deletedAt !== null && isOld(scan.deletedAt, now)) return null;
  const old = scan.deletedPages.filter(({ deletedAt }) => isOld(deletedAt, now)).map(({ id }) => id);
  return old.length ? withoutTrace(scan, old) : scan;
}

/** True when the first should be kept. Every phone has to answer the same, so ties are settled by the content itself. */
const wins = (stampA: number, stampB: number, a: unknown, b: unknown): boolean => (stampA === stampB ? textFor(a) >= textFor(b) : stampA > stampB);

/** One page from two versions of it, with the other version when both were edited separately. */
function mergePage(a: Shelved, b: Shelved): { readonly page: Shelved; readonly other: DeletedPage | null } {
  const latest = wins(a.changedAt, b.changedAt, a, b) ? a : b;
  const grew = (next: Page, old: Page): boolean => next.picture === old.picture || next.was.includes(old.picture);
  const apart = !grew(a, b) && !grew(b, a);
  // Hiding too much is easy to undo. Showing what someone hid isn't, so the version with more black boxes stays.
  const keepA = apart ? (a.marks.length === b.marks.length ? latest === a : a.marks.length > b.marks.length) : a.picture === b.picture ? latest === a : grew(a, b);
  const [kept, left] = keepA ? [a, b] : [b, a];
  const sameWas = textFor(a.was) === textFor(b.was);
  const was = apart || (a.picture === b.picture && !sameWas) ? [...new Set([...a.was, ...b.was, left.picture])].filter((name) => name !== kept.picture).sort().slice(-MAX_HISTORY) : kept.was;
  // Corrected words fit the same photo, whatever else was done to the page.
  const typed = left.source === kept.source && left.wordsAt > kept.wordsAt ? left : kept;
  const page = { ...alive(kept), was, words: typed.words, wordsAt: typed.wordsAt, changedAt: latest.changedAt };
  const deletedAt = latest.deletedAt;
  return {
    page: deletedAt === undefined ? page : { ...page, deletedAt, place: latest.place ?? 0, ...(latest.version ? { version: true } : {}) },
    other: apart ? { ...alive(left), id: `${left.id}-${left.picture.replace(/\.\w+$/, "")}`, deletedAt: latest.changedAt, place: 0, version: true } : null,
  };
}

const isDeleted = (page: Shelved): page is DeletedPage => page.deletedAt !== undefined;

/** Puts two versions of a scan together. Each part keeps its newest edit, and no page is lost. */
export function mergeScans(a: Scan, b: Scan): Scan {
  const stamp = (scan: Scan, part: Part): number => scan.stamps[part] ?? 0;
  const pick = (part: Part, valueOf: (scan: Scan) => unknown): Scan => (wins(stamp(a, part), stamp(b, part), valueOf(a), valueOf(b)) ? a : b);
  const named = pick("title", ({ title, named: typed }) => [title, typed]);
  const first = pick("order", ({ pages }) => idsOf(pages));
  const second = first === a ? b : a;
  const gonePages = [...new Set([...a.gonePages, ...b.gonePages])].sort();

  const all = new Map<string, Shelved>();
  const others: DeletedPage[] = [];
  for (const page of [...first.pages, ...first.deletedPages, ...second.pages, ...second.deletedPages]) {
    if (gonePages.includes(page.id)) continue;
    const known = all.get(page.id);
    const merged = known ? mergePage(known, page) : { page, other: null };
    all.set(page.id, merged.page);
    if (merged.other && !gonePages.includes(merged.other.id)) others.push(merged.other);
  }
  others.forEach((page) => all.has(page.id) || all.set(page.id, page));
  const deletedPages = [...all.values()].filter(isDeleted).sort((x, y) => x.deletedAt - y.deletedAt || (x.id < y.id ? -1 : 1));
  return {
    id: a.id,
    createdAt: Math.min(a.createdAt, b.createdAt),
    changedAt: Math.max(a.changedAt, b.changedAt),
    title: named.title,
    named: named.named,
    kind: pick("kind", ({ kind }) => kind).kind,
    receipt: pick("receipt", ({ receipt }) => receipt).receipt,
    contact: pick("contact", ({ contact }) => contact).contact,
    expiry: pick("expiry", ({ expiry }) => expiry).expiry,
    folder: pick("folder", ({ folder }) => folder).folder,
    favorite: pick("favorite", ({ favorite }) => favorite).favorite,
    deletedAt: pick("deletedAt", ({ deletedAt }) => deletedAt).deletedAt,
    stamps: Object.fromEntries(PARTS.flatMap((part) => (a.stamps[part] === undefined && b.stamps[part] === undefined ? [] : [[part, Math.max(stamp(a, part), stamp(b, part))]]))),
    codes: [...new Map([...first.codes, ...second.codes].map((code) => [code.value, code])).values()],
    pages: [...all.values()].filter((page) => !isDeleted(page)),
    deletedPages,
    gonePages,
  };
}
