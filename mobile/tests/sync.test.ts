import { test } from "node:test";
import assert from "node:assert/strict";
import { nextChange, sync, type Cloud, type Entry, type Local } from "../src/lib/sync";
import { expire, mergeScans, revise, withoutPage, withPage } from "../src/lib/versions";
import type { Page, Scan } from "../src/lib/types";

const page = (id: string, picture = `${id}-look.jpg`): Page => ({ id, source: `${id}.jpg`, picture, width: 10, height: 14, filter: "clean", marks: [], items: [], original: null, corners: null, wordsAt: 0, words: [], codes: [], changedAt: 0, was: [] });
const scan = (id: string, changedAt: number, more: Partial<Scan> = {}): Scan => ({ id, kind: "document", title: id, named: false, createdAt: 1, changedAt, stamps: {}, deletedAt: null, pages: [page(`${id}1`)], deletedPages: [], gonePages: [], codes: [], receipt: null, contact: null, expiry: null, folder: null, favorite: false, ...more });
/** An edit, the way the app saves one. */
const edit = (phone: Phone, id: string, at: number, change: Partial<Scan>): void => {
  const old = phone.scans.get(id)?.scan;
  assert.ok(old);
  phone.save(revise(old, { ...old, ...change }, at));
};

/** iCloud as a folder in memory. */
class Drive implements Omit<Cloud, "put" | "get"> {
  readonly files = new Map<string, string>();
  list = async (): Promise<readonly string[]> => [...this.files.keys()];
  read = async (name: string): Promise<string> => {
    const text = this.files.get(name);
    if (text === undefined) throw new Error(`no ${name}`);
    return text;
  };
  write = async (name: string, text: string): Promise<void> => void this.files.set(name, text);
  remove = async (names: readonly string[]): Promise<void> => names.forEach((name) => this.files.delete(name));
}

class Phone implements Local {
  readonly scans = new Map<string, Entry>();
  readonly pictures = new Set<string>();
  offline = false;
  constructor(readonly drive: Drive) {}
  entries = (): readonly Entry[] => [...this.scans.values()];
  hasPicture = (name: string): boolean => this.pictures.has(name);
  apply = async (next: Scan): Promise<void> => void this.scans.set(next.id, { id: next.id, changedAt: next.changedAt, scan: next });
  forget = async (id: string): Promise<void> => void this.scans.delete(id);
  save(next: Scan): void {
    next.pages.forEach((item) => [item.source, item.picture].forEach((name) => this.pictures.add(name)));
    void this.apply(next);
  }
  delete(id: string, changedAt: number): void {
    this.scans.set(id, { id, changedAt, scan: null });
  }
  sync = () =>
    sync(this, {
      list: this.drive.list,
      read: this.drive.read,
      write: this.drive.write,
      remove: this.drive.remove,
      put: async (name) => {
        if (!this.pictures.has(name)) throw new Error(`no local ${name}`);
        this.drive.files.set(name, "picture");
      },
      get: async (name) => {
        if (this.offline || !this.drive.files.has(name)) throw new Error(`no ${name}`);
        this.pictures.add(name);
      },
    });
  title = (id: string): string | undefined => this.scans.get(id)?.scan?.title;
}
const pair = (): { readonly drive: Drive; readonly a: Phone; readonly b: Phone } => {
  const drive = new Drive();
  return { drive, a: new Phone(drive), b: new Phone(drive) };
};

test("a scan reaches the other phone with all its pictures", async () => {
  const { a, b } = pair();
  a.save(scan("x", 10));
  assert.deepEqual(await a.sync(), { sent: 1, received: 0, waiting: 0 });
  assert.deepEqual(await b.sync(), { sent: 0, received: 1, waiting: 0 });
  assert.deepEqual(b.scans.get("x"), a.scans.get("x"));
  assert.deepEqual([...b.pictures].sort(), ["x1-look.jpg", "x1.jpg"]);
  assert.deepEqual(await b.sync(), { sent: 0, received: 0, waiting: 0 });
});

test("the newest change wins on both phones, whoever syncs first", async () => {
  const { a, b, drive } = pair();
  a.save(scan("x", 10));
  await a.sync();
  await b.sync();
  edit(a, "x", 20, { title: "older edit" });
  edit(b, "x", 30, { title: "newer edit" });
  await b.sync();
  await a.sync();
  await b.sync();
  assert.deepEqual([a.title("x"), b.title("x")], ["newer edit", "newer edit"]);
  assert.equal([...drive.files.keys()].filter((name) => name.endsWith(".json")).length, 1);
});

test("replaced pictures are cleared from iCloud, and shared ones stay", async () => {
  const { a, drive } = pair();
  a.save(scan("x", 10));
  await a.sync();
  edit(a, "x", 20, { pages: [page("x1", "new-look.jpg")] });
  await a.sync();
  assert.deepEqual([...drive.files.keys()].filter((name) => name.endsWith(".jpg")).sort(), ["new-look.jpg", "x1.jpg"]);
});

test("a delete reaches the other phone and clears iCloud", async () => {
  const { a, b, drive } = pair();
  a.save(scan("x", 10));
  await a.sync();
  await b.sync();
  a.delete("x", 20);
  await a.sync();
  await b.sync();
  assert.equal(b.scans.has("x"), false);
  assert.deepEqual([...drive.files.keys()], ["x~20.gone"]);
});

test("an edit made after the delete brings the scan back", async () => {
  const { a, b } = pair();
  a.save(scan("x", 10));
  await a.sync();
  await b.sync();
  a.delete("x", 20);
  edit(b, "x", 30, { title: "kept" });
  await a.sync();
  await b.sync();
  await a.sync();
  assert.deepEqual([a.title("x"), b.title("x")], ["kept", "kept"]);
  assert.ok(a.pictures.has("x1.jpg"));
});

test("an empty iCloud never deletes anything", async () => {
  const { a, drive } = pair();
  a.save(scan("x", 10));
  await a.sync();
  drive.files.clear();
  await a.sync();
  assert.equal(a.title("x"), "x");
  assert.ok(drive.files.has("x1.jpg"));
});

test("a scan waits until every picture has arrived", async () => {
  const { a, b, drive } = pair();
  a.save(scan("x", 10));
  await a.sync();
  drive.files.delete("x1.jpg");
  assert.deepEqual(await b.sync(), { sent: 0, received: 0, waiting: 1 });
  assert.equal(b.scans.has("x"), false);
  await a.sync(); // sees the gap and sends the picture again
  assert.equal((await b.sync()).received, 1);
});

test("one bad scan doesn't stop the others, and without a connection they all wait", async () => {
  const { a, b, drive } = pair();
  ["p", "q", "r", "s"].forEach((id) => a.save(scan(id, 10)));
  await a.sync();
  drive.files.set("p~10.json", "{broken");
  assert.deepEqual(await b.sync(), { sent: 0, received: 3, waiting: 1 });
  const c = new Phone(drive);
  c.offline = true;
  assert.deepEqual(await c.sync(), { sent: 0, received: 0, waiting: 4 });
});

test("an edit made during a sync never clears the copy in iCloud", async () => {
  const { a, drive } = pair();
  a.save(scan("x", 10));
  await a.sync();
  const write = drive.write;
  edit(a, "x", 20, { title: "second" });
  drive.write = async (name, text) => {
    await write(name, text);
    edit(a, "x", 30, { title: "third", pages: [page("x1", "third.jpg")] });
  };
  await a.sync();
  assert.deepEqual([...drive.files.keys()].sort(), ["x1-look.jpg", "x1.jpg", "x~20.json"]);
  drive.write = write;
  await a.sync();
  assert.deepEqual([...drive.files.keys()].sort(), ["third.jpg", "x1.jpg", "x~30.json"]);
});

test("a file from iCloud can't reach outside the scans folder", async () => {
  const { b, drive } = pair();
  const evil = scan("x", 10, { pages: [page("x1", "../../secret.jpg")] });
  drive.files.set("x~10.json", JSON.stringify({ version: 1, scan: evil }));
  drive.files.set("../../secret.jpg", "picture");
  assert.equal((await b.sync()).waiting, 1);
  assert.equal(b.scans.size, 0);
  drive.files.clear();
  drive.files.set("y~10.json", JSON.stringify({ version: 2, scan: scan("y", 10) }));
  drive.files.set("notes.txt", "hello");
  assert.deepEqual(await b.sync(), { sent: 0, received: 0, waiting: 1 });
});

test("a clock that runs behind still makes a newer change", () => {
  assert.equal(nextChange(100, 50), 101);
  assert.equal(nextChange(100, 500), 500);
});

const both = async (change: (a: Phone, b: Phone) => void, start: Partial<Scan> = {}): Promise<readonly [Scan, Scan, Drive]> => {
  const { a, b, drive } = pair();
  a.save(scan("x", 10, start));
  await a.sync();
  await b.sync();
  change(a, b);
  for (const phone of [a, b, a, b]) await phone.sync();
  const [left, right] = [a.scans.get("x")?.scan, b.scans.get("x")?.scan];
  assert.ok(left && right);
  assert.deepEqual(left, right);
  assert.deepEqual(await a.sync(), { sent: 0, received: 0, waiting: 0 });
  for (const item of [...left.pages, ...left.deletedPages]) for (const phone of [a, b]) assert.ok(phone.pictures.has(item.picture) && phone.pictures.has(item.source) && drive.files.has(item.picture));
  assert.equal([...drive.files.keys()].filter((name) => name.startsWith("x~")).length, 1);
  return [left, right, drive];
};

test("edits to different parts of a scan are both kept", async () => {
  const [kept] = await both((a, b) => {
    edit(a, "x", 20, { title: "Renamed", named: true });
    edit(b, "x", 30, { receipt: { date: null, total: 99, currency: "USD" } });
  });
  assert.deepEqual([kept.title, kept.named, kept.receipt?.total], ["Renamed", true, 99]);
});

test("pages added on two phones are all there, and a new order stays", async () => {
  const [kept] = await both((a, b) => {
    edit(a, "x", 20, { pages: [page("x2"), page("x1")] });
    edit(b, "x", 30, { pages: [page("x1"), page("x2"), page("b1")] });
  }, { pages: [page("x1"), page("x2")] });
  assert.deepEqual(kept.pages.map(({ id }) => id), ["x2", "x1", "b1"]);
});

test("when one page is edited on both phones, the other version waits in Recently deleted", async () => {
  const [kept] = await both((a, b) => {
    edit(a, "x", 20, { pages: [{ ...page("x1", "gray.jpg"), filter: "gray" }] });
    edit(b, "x", 30, { pages: [{ ...page("x1", "ink.jpg"), filter: "ink" }] });
  });
  assert.deepEqual(kept.pages.map(({ picture }) => picture), ["ink.jpg"]);
  assert.deepEqual(kept.deletedPages.map(({ picture, version }) => [picture, version]), [["gray.jpg", true]]);
});

test("a black box never loses to a newer edit without it", async () => {
  const [kept] = await both((a, b) => {
    edit(a, "x", 20, { pages: [{ ...page("x1", "hidden.jpg"), marks: [{ x: 0, y: 0, w: 1, h: 0.1 }] }] });
    edit(b, "x", 30, { pages: [{ ...page("x1", "ink.jpg"), filter: "ink" }] });
  });
  assert.deepEqual(kept.pages.map(({ picture }) => picture), ["hidden.jpg"]);
});

test("taking a black box away is an ordinary later edit", async () => {
  const marked = { ...page("x1", "hidden.jpg"), marks: [{ x: 0, y: 0, w: 1, h: 0.1 }] };
  const [kept] = await both((a) => edit(a, "x", 20, { pages: [{ ...marked, picture: "clear.jpg", marks: [] }] }), { pages: [marked] });
  assert.deepEqual([kept.pages[0].marks, kept.deletedPages], [[], []]);
});

test("a deleted page can come back where it was, and a rename elsewhere doesn't undo the delete", async () => {
  const [kept] = await both((a, b) => {
    const old = a.scans.get("x")?.scan;
    assert.ok(old);
    a.save(revise(old, withoutPage(old, "x1", 20), 20));
    edit(b, "x", 30, { title: "Renamed" });
  }, { pages: [page("x1"), page("x2")] });
  assert.deepEqual([kept.title, kept.pages.map(({ id }) => id), kept.deletedPages.map(({ id }) => id)], ["Renamed", ["x2"], ["x1"]]);
  const back = withPage(kept, "x1");
  assert.deepEqual([back.pages.map(({ id }) => id), back.deletedPages], [["x1", "x2"], []]);
  assert.equal("deletedAt" in back.pages[0], false);
});

test("a scan in Recently deleted stays there after an edit on another phone", async () => {
  const [kept] = await both((a, b) => {
    edit(a, "x", 20, { deletedAt: 20 });
    edit(b, "x", 30, { title: "Renamed" });
  });
  assert.deepEqual([kept.title, kept.deletedAt], ["Renamed", 20]);
});

test("after 30 days a page is gone for good, and an old copy can't bring it back", () => {
  const DAY = 86_400_000;
  const start = scan("x", 10, { pages: [page("x1"), page("x2")] });
  const deleted = revise(start, withoutPage(start, "x1", 20), 20);
  assert.equal(expire(deleted, 20 + 29 * DAY), deleted);
  const cleared = revise(deleted, expire(deleted, 20 + 31 * DAY) ?? deleted, 21 + 31 * DAY);
  assert.deepEqual([cleared.deletedPages, cleared.gonePages], [[], ["x1"]]);
  const stale = revise(start, { ...start, title: "Renamed" }, 30);
  const merged = mergeScans(cleared, stale);
  assert.deepEqual([merged.title, merged.pages.map(({ id }) => id), merged.deletedPages], ["Renamed", ["x2"], []]);
  assert.equal(expire({ ...start, deletedAt: 20 }, 20 + 31 * DAY), null);
});

test("both phones put two versions together the same way", () => {
  const start = scan("x", 10, { pages: [page("x1"), page("x2")] });
  const left = revise(start, { ...start, title: "A", pages: [page("x2"), page("x1", "a.jpg"), page("a1")] }, 20);
  const right = revise(start, { ...start, title: "B", kind: "id", pages: [page("x1", "b.jpg"), page("b1"), page("x2")] }, 20);
  assert.deepEqual(mergeScans(left, right), mergeScans(right, left));
  const merged = mergeScans(left, right);
  assert.deepEqual(mergeScans(merged, left), merged);
  assert.deepEqual(mergeScans(merged, right), merged);
});

test("three phones always end up the same, whatever they do and in whatever order", async () => {
  let seed = 7;
  const random = (max: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * max);
  };
  for (let round = 0; round < 300; round += 1) {
    const drive = new Drive();
    const phones = [new Phone(drive), new Phone(drive), new Phone(drive)];
    phones[0].save(scan("x", 10, { pages: [page("x1"), page("x2")] }));
    for (const phone of phones) await phone.sync();
    const marked = new Set<string>();
    for (let step = 1; step <= 12; step += 1) {
      const phone = phones[random(3)];
      const old = phone.scans.get("x")?.scan;
      assert.ok(old);
      const at = 10 + step;
      const name = `r${round}s${step}`;
      const target = old.pages[random(old.pages.length)];
      const action = random(7);
      if (action === 0) await phone.sync();
      else if (action === 1) edit(phone, "x", at, { title: name });
      else if (action === 2) edit(phone, "x", at, { pages: [...old.pages, page(name)] });
      else if (action === 3 && old.pages.length > 1) phone.save(revise(old, withoutPage(old, target.id, at), at));
      else if (action === 4 && old.deletedPages.length) phone.save(revise(old, withPage(old, old.deletedPages[0].id), at));
      else if (action === 5) edit(phone, "x", at, { pages: [...old.pages].reverse() });
      else if (action === 6 && target) {
        edit(phone, "x", at, { pages: old.pages.map((item) => (item.id === target.id ? { ...item, picture: `${name}.jpg`, marks: [...item.marks, { x: 0, y: 0, w: 1, h: 0.1 }] } : item)) });
        marked.add(target.id);
      }
    }
    for (let turn = 0; turn < 4; turn += 1) for (const phone of phones) await phone.sync();
    const [one, two, three] = phones.map(({ scans }) => scans.get("x")?.scan);
    assert.ok(one);
    assert.deepEqual(two, one, `round ${round}`);
    assert.deepEqual(three, one, `round ${round}`);
    for (const phone of phones) assert.deepEqual(await phone.sync(), { sent: 0, received: 0, waiting: 0 }, `round ${round}`);
    assert.equal(new Set([...one.pages, ...one.deletedPages].map(({ id }) => id)).size, one.pages.length + one.deletedPages.length);
    for (const item of one.pages) assert.equal(marked.has(item.id) && !item.marks.length, false, `round ${round}: a black box was lost`);
  }
});
