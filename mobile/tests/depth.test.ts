import { test } from "node:test";
import assert from "node:assert/strict";
import { docx, xlsx } from "../src/lib/docx";
import { identityFrom, remindersFor } from "../src/lib/identity";
import { pagesIn } from "../src/lib/ranges";
import { guessCategory, readReceipt } from "../src/lib/receipt";
import { reportOf } from "../src/lib/receipt-list";
import { numberIn, tablesOn } from "../src/lib/tables";
import type { Scan, Word } from "../src/lib/types";

const TODAY = new Date(2027, 0, 1, 12);
const CHAR = 0.01;
/** Each cell is [where it starts, its text]. */
const laid = (...rows: (readonly (readonly [number, string])[])[]): readonly Word[] =>
  rows.flatMap((cells, row) => cells.flatMap(([start, text], cell) => {
    let x = start;
    return text.split(" ").map((part) => {
      const word = { text: part, line: row * 10 + cell, x, y: 0.1 + row * 0.03, w: part.length * CHAR, h: 0.018 };
      x += word.w + 0.006;
      return word;
    });
  }));
const lines = (...texts: string[]): readonly Word[] => laid(...texts.map((text) => [[0.02, text] as const]));

test("tax is read from its own row, and several taxes are added up", () => {
  const tax = (...rows: string[]): number | null | undefined => readReceipt(rows, "US", TODAY).tax;
  assert.equal(tax("Shop", "Subtotal 10.75", "Sales tax 0.94", "TOTAL 11.69"), 0.94);
  assert.equal(tax("Shop", "GST 1.00", "PST 1.40", "TOTAL 22.40"), 2.4);
  assert.equal(tax("Shop", "TAX INVOICE 10023344", "Tax ID 12-3456789", "TOTAL 22.40"), null);
  assert.equal(tax("Shop", "Total incl. VAT 22.40"), null);
  assert.equal(tax("Shop", "Tax 19.00", "TOTAL 22.40"), null, "more than any real tax");
});

test("a category is guessed from the shop and what it sells", () => {
  const of = (...rows: string[]): string | null => guessCategory(rows);
  assert.deepEqual([of("CORNER COFFEE", "Flat white"), of("SHELL", "Unleaded 30 L"), of("City Taxi"), of("Grand Hotel", "2 nights"), of("City Pharmacy"), of("Bob's", "Thing 3.00")], ["food", "fuel", "travel", "lodging", "health", null]);
});

const scan = (id: string, over: Partial<Scan>): Scan => ({ id, kind: "receipt", title: "Shop", named: false, createdAt: TODAY.getTime(), changedAt: 1, stamps: {}, deletedAt: null, pages: [], deletedPages: [], gonePages: [], codes: [], receipt: null, contact: null, expiry: null, folder: null, favorite: false, expiry: null, ...over });

test("a report lists each receipt, then adds up each category and currency", () => {
  const report = reportOf([
    scan("b", { title: "Taxi", receipt: { date: "2026-12-05", total: 20, currency: "USD", tax: null, category: "travel" } }),
    scan("a", { title: "Cafe", receipt: { date: "2026-12-04", total: 11.69, currency: "USD", tax: 0.94, category: "food" } }),
    scan("c", { title: "Bar", receipt: { date: "2026-12-06", total: 9, currency: "EUR", tax: null, category: "food" } }),
  ], "Berlin trip");
  assert.equal(report.title, "Berlin trip");
  assert.deepEqual(report.rows.filter(({ strong }) => !strong).slice(0, 3).map(({ left }) => left.split(", ").pop()), ["Cafe", "Taxi", "Bar"]);
  const of = (name: string): string | undefined => report.rows.find(({ left }) => left === name)?.right;
  assert.deepEqual([of("Food and drinks"), of("Travel"), of("Tax"), of("Total")], ["€9.00 + $11.69", "$20.00", "$0.94", "€9.00 + $31.69"]);
});

test("the code lines on a passport give its details", () => {
  const passport = identityFrom(lines("P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", "L898902C36UTO7408122F1204159ZE184226B<<<<<10"), "US", TODAY);
  assert.deepEqual(passport, { name: "Anna Maria Eriksson", number: "L898902C3", birth: "1974-08-12", expires: "2012-04-15" });
  const card = identityFrom(lines("I<UTOD231458907<<<<<<<<<<<<<<<", "7408122F1204159UTO<<<<<<<<<<<6", "ERIKSSON<<ANNA<MARIA<<<<<<<<<<"), "US", TODAY);
  assert.deepEqual([card.number, card.birth, card.expires, card.name], ["D23145890", "1974-08-12", "2012-04-15", "Anna Maria Eriksson"]);
});

test("a licence gives its dates by their labels", () => {
  const licence = identityFrom(lines("DRIVER LICENSE", "4d DL X1234567", "4b EXP 03/04/2030", "DOB 01/02/1990", "ISS 03/04/2022"), "US", TODAY);
  assert.deepEqual([licence.expires, licence.birth, licence.name], ["2030-03-04", "1990-01-02", null]);
  assert.equal(identityFrom(lines("Date of expiry", "04.03.2030"), "DE", TODAY).expires, "2030-03-04");
  assert.equal(identityFrom(lines("RENTAL AGREEMENT", "1 February 2027"), "US", TODAY).expires, null);
});

test("reminders come 60 days and a week before, and never name anyone", () => {
  const id = (expires: string, remind: boolean): Scan => scan("x", { kind: "id", title: "Anna's passport", expiry: { date: expires, remind } });
  assert.deepEqual(remindersFor([id("2027-06-01", true)], TODAY).map(({ day }) => day), ["2027-04-02", "2027-05-25"]);
  assert.deepEqual(remindersFor([id("2027-01-20", true)], TODAY).map(({ day }) => day), ["2027-01-13"]);
  assert.deepEqual(remindersFor([id("2027-06-01", false), id("2026-06-01", true)], TODAY), []);
  assert.ok(!/Anna/.test(JSON.stringify(remindersFor([id("2027-06-01", true)], TODAY))));
});

test("a table is found by its columns", () => {
  const words = laid([[0.05, "Price list for the spring season"]], [[0.05, "Item"], [0.5, "Qty"], [0.8, "Price"]], [[0.05, "Flat white"], [0.52, "2"], [0.78, "9.00"]], [[0.05, "Large bagel with cheese"], [0.52, "1"], [0.78, "6.25"]], [[0.05, "Discount"], [0.78, "-1.00"]], [[0.05, "Thank you for your order"]]);
  const [table, ...others] = tablesOn(words);
  assert.equal(others.length, 0);
  assert.deepEqual(table.rows, [["Item", "Qty", "Price"], ["Flat white", "2", "9.00"], ["Large bagel with cheese", "1", "6.25"], ["Discount", "", "-1.00"]]);
});

test("ordinary text isn't a table", () => {
  assert.deepEqual(tablesOn(lines("The tenant keeps the flat in good order", "and tells the owner about damage soon", "Monthly rent 950.00", "Deposit 1900.00")), []);
  const columns = "these are long lines of a newspaper column";
  assert.deepEqual(tablesOn(laid(...Array.from({ length: 5 }, () => [[0.02, columns], [0.55, columns]] as const))), []);
});

test("numbers go into a spreadsheet as numbers, and only when that's sure", () => {
  assert.deepEqual(["1,900.00", "1.900,50", "12", "-3.5", "$4.50", "0012", "1.900", "12/05/2026", "A1", "12%"].map(numberIn), [1900, 1900.5, 12, -3.5, null, null, null, null, null, null]);
});

test("Excel and Word files hold the table", () => {
  const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
  const sheet = text(xlsx([[["Item", "Price"], ["Tea & cake", "9.00"]], [["Second", "1"]]]));
  assert.ok(sheet.includes("xl/worksheets/sheet2.xml") && sheet.includes('<c r="B2"><v>9</v></c>') && sheet.includes("Tea &amp; cake"));
  assert.ok(text(docx([[{ text: "Hi", heading: false }, { rows: [["a", "b"]] }]])).includes("<w:tbl>"));
});

test("page ranges are read the way people write them", () => {
  assert.deepEqual([pagesIn("1-3, 5", 6), pagesIn("2", 3), pagesIn("3 - 1", 4), pagesIn("", 3), pagesIn("1–2;2", 3)], [[0, 1, 2, 4], [1], [0, 1, 2], [0, 1, 2], [0, 1]]);
  assert.deepEqual([pagesIn("7", 3), pagesIn("a", 3), pagesIn("0-2", 3)], [null, null, null]);
});
