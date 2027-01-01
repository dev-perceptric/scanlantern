import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { docx } from "../src/lib/docx";
import { paragraphsOf } from "../src/lib/paragraphs";
import type { Word } from "../src/lib/types";

/** A line as one wide word: text, left, right, top, height. */
const line = (text: string, at: number, left: number, right: number, top: number, h = 0.02): Word => ({ text, line: at, x: left, y: top, w: right - left, h });

test("joins the lines of a paragraph and keeps separate ones apart", () => {
  const words = [
    line("Agreement", 0, 0.1, 0.5, 0.05, 0.04),
    line("The tenant keeps the flat in good", 1, 0.1, 0.9, 0.15),
    line("order and tells the own-", 2, 0.1, 0.88, 0.175),
    line("er about damage soon.", 3, 0.1, 0.5, 0.2),
    line("Rent is due monthly.", 4, 0.1, 0.45, 0.225),
    line("- keys", 5, 0.1, 0.2, 0.3),
  ];
  assert.deepEqual(paragraphsOf(words), [
    { text: "Agreement", heading: true },
    { text: "The tenant keeps the flat in good order and tells the owner about damage soon.", heading: false },
    { text: "Rent is due monthly.", heading: false },
    { text: "- keys", heading: false },
  ]);
  assert.deepEqual(paragraphsOf([]), []);
});

test("writes a Word file that opens, with every page and no broken characters", () => {
  const folder = mkdtempSync(join(tmpdir(), "docx-"));
  try {
    const file = join(folder, "a.docx");
    writeFileSync(file, docx([[{ text: "Café & <Lease> \u0007日本", heading: true }], [{ text: "Second", heading: false }]]));
    assert.match(execFileSync("unzip", ["-t", file]).toString(), /No errors/);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"]).toString();
    assert.ok(xml.includes("Café &amp; &lt;Lease&gt; 日本"));
    assert.equal(xml.match(/w:type="page"/g)?.length, 1);
    assert.ok(xml.indexOf("Lease") < xml.indexOf("Second"));
    execFileSync("unzip", ["-p", file, "[[]Content_Types].xml"]);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
