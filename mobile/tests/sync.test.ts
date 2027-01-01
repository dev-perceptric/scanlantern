import { test } from "node:test";
import assert from "node:assert/strict";
import { nextChange, sync, type Cloud, type Entry, type Local } from "../src/lib/sync";
import type { Page, Scan } from "../src/lib/types";

const page = (id: string, picture = `${id}-look.jpg`): Page => ({ id, source: `${id}.jpg`, picture, width: 10, height: 14, filter: "clean", marks: [], signature: null, words: [] });
const scan = (id: string, changedAt: number, more: Partial<Scan> = {}): Scan => ({ id, kind: "document", title: id, createdAt: 1, changedAt, pages: [page(`${id}1`)], codes: [], receipt: null, ...more });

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
  a.save(scan("x", 20, { title: "older edit" }));
  b.save(scan("x", 30, { title: "newer edit" }));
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
  a.save(scan("x", 20, { pages: [page("x1", "new-look.jpg")] }));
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
  b.save(scan("x", 30, { title: "kept" }));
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
  a.save(scan("x", 20, { title: "second" }));
  drive.write = async (name, text) => {
    await write(name, text);
    a.save(scan("x", 30, { title: "third", pages: [page("x1", "third.jpg")] }));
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
