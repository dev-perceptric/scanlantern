import { test } from "node:test";
import assert from "node:assert/strict";
import { guessKind } from "../src/lib/detect";
import { readAmount } from "../src/lib/money";
import { readDate, readReceipt, rowsOf, shopOf } from "../src/lib/receipt";
import { byMonth, copiesOf, receiptsCsv, sumOf } from "../src/lib/receipt-list";
import type { Page, Scan, Word } from "../src/lib/types";

const TODAY = new Date(2027, 0, 15);
/** One row of text. Vision reports the left and right halves of a receipt as separate lines, so " | " splits them here too. */
const paper = (...rows: string[]): readonly Word[] =>
  rows.flatMap((row, index) => row.split(" | ").flatMap((half, side) => half.split(" ").map((text, at) => ({ text, line: index + side * 100, x: side * 0.6 + at * 0.08, y: index * 0.05 + side * 0.004, w: 0.07, h: 0.03 }))));
const page = (words: readonly Word[], more: Partial<Page> = {}): Page => ({ id: "p", source: "s", picture: "r", width: 1000, height: 2400, filter: "clean", marks: [], items: [], original: null, corners: null, wordsAt: 0, words, codes: [], changedAt: 0, was: [], ...more });
const receipt = (title: string, date: string | null, total: number | null, currency: string | null = "USD"): Scan => ({ id: title, kind: "receipt", title, named: false, createdAt: new Date(2026, 11, 30).getTime(), changedAt: 0, stamps: {}, deletedAt: null, pages: [], deletedPages: [], gonePages: [], codes: [], receipt: { date, total, currency } });
const read = (rows: readonly string[], region = "US") => readReceipt(rowsOf(paper(...rows)), region, TODAY);

const COFFEE = ["CORNER COFFEE", "12 Market Street", "Tel 555 0100", "12/05/2026 09:14", "Flat white | 4.50", "Bagel | 6.25", "Subtotal | 10.75", "Sales tax | 0.94", "TOTAL | $11.69", "VISA 4242 | 11.69", "Thank you"];

test("joins the two halves of a row", () => {
  assert.deepEqual(rowsOf(paper("TOTAL | $11.69", "Thank you")), ["TOTAL $11.69", "Thank you"]);
});

test("reads the total, not the subtotal, the tax or the card line", () => {
  assert.deepEqual(read(COFFEE), { date: "2026-12-05", total: 11.69, currency: "USD", tax: 0.94, category: "food" });
  assert.equal(read(["Shop", "Total items | 3", "Total savings | 5.00", "Total | 20.00", "Cash | 50.00", "Change | 30.00"]).total, 20);
  assert.equal(read(["Shop", "Total | 20.00", "Tip | 4.00", "Grand total | 24.00"]).total, 24);
  assert.equal(read(["Shop", "TOTAL", "18.40", "Cash"]).total, 18.4);
  assert.equal(read(["Shop", "Total incl. VAT | 20.00", "Total VAT | 33.00"]).total, 20);
});

test("says nothing when there is no clear total", () => {
  assert.equal(read(["Shop", "Apples | 3.00", "Pears | 4.00"]).total, null);
});

test("reads money the way each country writes it", () => {
  assert.equal(readAmount("1,234.50", "USD"), 1234.5);
  assert.equal(readAmount("1.234,50", "EUR"), 1234.5);
  assert.equal(readAmount("120.000", "VND"), 120000);
  assert.equal(readAmount("1,200", "JPY"), 1200);
  assert.equal(readAmount("1.250", "KWD"), 1.25);
  assert.equal(readAmount("1 234,50", "SEK"), 1234.5);
  assert.equal(readAmount("12", "USD"), 12);
  assert.equal(readAmount("abc", "USD"), null);
  assert.deepEqual(read(["Bäckerei", "24.12.26", "Summe EUR | 7,80", "MwSt 7% | 0,51"], "DE"), { date: "2026-12-24", total: 7.8, currency: "EUR", tax: 0.51, category: "food" });
  assert.deepEqual(read(["Quan Pho", "05/12/2026", "Total | 120.000đ"], "VN"), { date: "2026-12-05", total: 120000, currency: "VND", tax: null, category: "food" });
  assert.equal(read(["Shop", "Total | $5.00"], "CA").currency, "CAD");
  assert.equal(read(["Shop", "Total | 5.00"], "GB").currency, "GBP");
});

test("reads dates, and uses the country only when the numbers don't settle it", () => {
  assert.equal(readDate("12/05/2026", "US", TODAY), "2026-12-05");
  assert.equal(readDate("05/12/2026", "GB", TODAY), "2026-12-05");
  assert.equal(readDate("24/12/2026", "US", TODAY), "2026-12-24");
  assert.equal(readDate("2026-12-24", "US", TODAY), "2026-12-24");
  assert.equal(readDate("Dec 24, 2026", "US", TODAY), "2026-12-24");
  assert.equal(readDate("24 December 2026", "GB", TODAY), "2026-12-24");
  assert.equal(readDate("12 Market 24", "US", TODAY), null);
  assert.equal(readDate("31/02/2026", "GB", TODAY), null);
  assert.equal(readDate("Tel 555 0100", "US", TODAY), null);
  // Neither 3 February nor 2 March 2027 has happened yet.
  assert.equal(readDate("02/03/2027", "US", TODAY), null);
  assert.equal(readDate("10/01/2027", "US", TODAY), "2027-01-10");
});

test("names the shop", () => {
  assert.equal(shopOf(rowsOf(paper(...COFFEE))), "Corner coffee");
  assert.equal(shopOf(["RECEIPT", "www.example.com", "12 High Street", "Joe's Hardware"]), "Joe's Hardware");
  assert.equal(shopOf(["1234", "--"]), null);
});

test("tells a receipt from other papers with totals", () => {
  assert.equal(guessKind([page(paper(...COFFEE))], []), "receipt");
  assert.equal(guessKind([page(paper("INVOICE 2210", "Design work | 400.00", "VAT | 80.00", "Total | 480.00"), { height: 1414 })], []), "document");
  assert.equal(guessKind([page(paper("RENTAL AGREEMENT", "Monthly rent 950.00", "The total is due in full"), { height: 1414 })], []), "document");
});

test("adds up by month and keeps currencies apart", () => {
  const months = byMonth([receipt("A", "2026-12-05", 0.1), receipt("B", "2026-12-06", 0.2), receipt("C", "2026-12-07", 9, "EUR"), receipt("D", "2026-11-01", 5), receipt("E", null, null)]);
  assert.deepEqual(months.map(({ month, scans }) => [month, scans.map(({ title }) => title)]), [["2026-12", ["E", "C", "B", "A"]], ["2026-11", ["D"]]]);
  assert.deepEqual(sumOf(months[0].scans), [{ currency: "EUR", total: 9 }, { currency: "USD", total: 0.3 }]);
});

test("the spreadsheet survives commas, quotes and names that look like formulas", () => {
  const csv = receiptsCsv([receipt('Joe, "the" shop', "2026-12-05", 11.5), receipt("=HYPERLINK(1)", "2026-12-04", 120000, "VND"), receipt("No total", null, null, null)]);
  assert.equal(csv, '\uFEFFShop,Date,Total,Currency,Tax,Category,Folder\r\n\'=HYPERLINK(1),2026-12-04,120000,VND,,,\r\n"Joe, ""the"" shop",2026-12-05,11.50,USD,,,\r\nNo total,,,,,,\r\n');
});

test("isn't fooled by other totals, and follows discounts and tips", () => {
  const total = (...rows: string[]): number | null => read(["Shop", ...rows]).total;
  assert.equal(total("TOTAL | 18.99", "YTD total spent | 1,250.00"), 18.99);
  assert.equal(total("Total | 20.00", "Total rewards earned | 200"), 20);
  assert.equal(total("Total | 20.00", "Total number of items | 35.00"), 20);
  assert.equal(total("Total | 50.00", "Discount | -10.00", "Amount due | 40.00"), 40);
  assert.equal(total("Amount due | 20.00", "Tip | 4.00", "Total | 24.00"), 24);
  assert.equal(total("Total | 20.00", "Visa | 20.00", "Balance due | 0.00"), 20);
  assert.equal(total("Importe | 12,50 €"), 12.5);
  assert.equal(total("Valor a pagar | 8,90"), 8.9);
  assert.equal(total("お会計 | ¥1,280"), 1280);
});

test("a refund counts as money back", () => {
  assert.equal(read(["Shop", "REFUND", "Total | 25.00"]).total, -25);
  assert.equal(read(["Shop", "Total | -25.00"]).total, -25);
  assert.equal(read(["Shop", "Total | 25.00-"]).total, -25);
  assert.equal(read(["Shop", "Refund total | 25.00"]).total, -25);
  assert.equal(read(["Shop", "Total | 25.00", "Refund within 30 days"]).total, 25);
  assert.equal(read(["Shop", "Refund | -5.00", "Total | 15.00"]).total, 15);
  assert.deepEqual(sumOf([receipt("A", "2026-12-05", 100), receipt("A", "2026-12-06", -25)]), [{ currency: "USD", total: 75 }]);
  assert.match(receiptsCsv([receipt("A", "2026-12-06", -25)]), /,-25\.00,USD/);
});

test("takes the currency printed next to the total", () => {
  assert.deepEqual(read(["Hotel", "Total EUR 100.00", "Total USD 112.00"]), { date: null, total: 112, currency: "USD", tax: null, category: "lodging" });
});

test("skips dates about something else", () => {
  assert.equal(read(["Shop", "Member since 03/01/2019", "12/28/2026", "Total | 5.00"]).date, "2026-12-28");
  assert.equal(read(["Shop", "Return by 01/10/2027", "Total | 5.00"]).date, null);
  assert.equal(read(["Shop", "Menu from 11/01/2026", "12/28/2026 14:05", "Total | 5.00"]).date, "2026-12-28");
});

test("spots the same receipt twice until the person says otherwise", () => {
  const first = receipt("Shop", "2026-12-05", 20);
  const again = { ...first, id: "again", title: "SHOP" };
  const ids = (item: Scan, all: readonly Scan[]): readonly string[] => copiesOf(item, all).map(({ id }) => id);
  assert.deepEqual(ids(first, [first, again]), ["again"]);
  assert.deepEqual(ids(first, [first, { ...again, title: "Bakery" }]), []);
  assert.deepEqual(ids(first, [first, { ...again, receipt: { date: null, total: 20, currency: "USD" } }]), []);
  assert.deepEqual(ids(first, [first, { ...again, receipt: { date: "2026-12-05", total: 20, currency: "USD", counted: true } }]), []);
});
