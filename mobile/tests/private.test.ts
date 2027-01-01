import { test } from "node:test";
import assert from "node:assert/strict";
import { findPrivate, withHidden } from "../src/lib/private";
import { readableUnder, leakedText } from "../src/lib/finished";
import { shareableWords } from "../src/lib/page";
import type { Box, Word } from "../src/lib/types";

const WIDE = 0.012;
/** One word per token, laid out like a page. */
const typed = (...lines: string[]): { words: readonly Word[]; marks: readonly Box[] } => ({
  marks: [],
  words: lines.flatMap((text, line) => {
    let x = 0.05;
    return text.split(" ").map((part) => {
      const word = { text: part, line, x, y: 0.05 + line * 0.04, w: part.length * WIDE, h: 0.02 };
      x += word.w + WIDE;
      return word;
    });
  }),
});
const found = (...lines: string[]): readonly string[] => findPrivate([typed(...lines)]).map(({ type, text }) => `${type}: ${text}`);

test("private details are found by their shape and their check digits", () => {
  assert.deepEqual(found("Pay with 4111 1111 1111 1111 today"), ["card: 4111 1111 1111 1111"]);
  assert.deepEqual(found("IBAN DE89 3704 0044 0532 0130 00 thanks"), ["account: DE89 3704 0044 0532 0130 00"]);
  assert.deepEqual(found("SSN 123-45-6789"), ["tax: 123-45-6789"]);
  assert.deepEqual(found("Write to anna@northwind.example."), ["email: anna@northwind.example."]);
  assert.deepEqual(found("Call +1 (555) 010-0199 or (555) 010-0123"), ["phone: +1 (555) 010-0199", "phone: (555) 010-0123"]);
  assert.deepEqual(found("P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<"), ["id: P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<"]);
});

test("numbers are found by the label next to them or above them", () => {
  assert.deepEqual(found("Account number 0012 3456 7890"), ["account: 0012 3456 7890"]);
  assert.deepEqual(found("Passport No: X1234567"), ["id: X1234567"]);
  assert.deepEqual(found("Date of birth: 4 March 1990", "DOB 03/04/1990"), ["birth: 4 March 1990", "birth: 03/04/1990"]);
  assert.deepEqual(found("Date of birth", "04.03.1990"), ["birth: 04.03.1990"]);
  assert.deepEqual(found("Licence number", "D1234567"), ["id: D1234567"]);
});

test("a bare number counts on an ID, and nowhere else", () => {
  const page = typed("DRIVER LICENSE", "SAMPLE ANNA", "No X1234567");
  assert.deepEqual([findPrivate([page], true).map(({ text }) => text), findPrivate([page])], [["X1234567"], []]);
});

test("ordinary numbers are left alone", () => {
  assert.deepEqual(found("Invoice number 10023344", "Total 1,900.00 on 12/05/2026 09:14", "Starts 1 February 2027", "4111 1111 1111 1112", "Flat 4, 12 Example Street", "Your account is ready in 2027"), []);
});

test("hiding a detail takes its words out, and it isn't suggested again", () => {
  const page = typed("Rent 950.00", "Account number 0012 3456 7890 please");
  const marks = withHidden(page.marks, findPrivate([page])[0]);
  const left = shareableWords({ ...page, marks }).map(({ text }) => text);
  assert.deepEqual(left, ["Rent", "950.00", "Account", "number", "please"]);
  assert.deepEqual(findPrivate([{ ...page, marks }]), []);
});

test("the finished file is checked for anything still readable under a black box", () => {
  const page = { ...typed("Account 00123456"), items: [] };
  const marks = withHidden([], { type: "account", text: "", page: 0, boxes: [page.words[1]] });
  assert.deepEqual(readableUnder({ marks, items: [] }, page.words).map(({ text }) => text), ["00123456"]);
  assert.deepEqual(readableUnder({ marks, items: [] }, [page.words[0]]), []);
  assert.deepEqual(readableUnder({ marks, items: [{ type: "text", box: page.words[1], text: "me", turn: 0 }] }, page.words), []);
  assert.deepEqual([leakedText([{ ...page, marks }], "Account"), leakedText([{ ...page, marks }], "Account 00123456")], [[], ["00123456"]]);
});
