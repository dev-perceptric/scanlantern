import { test } from "node:test";
import assert from "node:assert/strict";
import { readCode } from "../src/lib/code";
import { contactFrom, vCard } from "../src/lib/contact";
import { guessKind } from "../src/lib/detect";
import { suggestTitle } from "../src/lib/title";
import type { Page, Word } from "../src/lib/types";

/** Each row is its text, and how tall its letters are. */
const words = (...rows: readonly (readonly [string, number?])[]): readonly Word[] => rows.flatMap(([row, h = 0.04], line) => row.split(" ").map((text, at) => ({ text, line, x: at * 0.1, y: line * 0.09, w: 0.09, h })));
const page = (list: readonly Word[], width = 1050, height = 600): Page => ({ id: "p", source: "s", picture: "r", width, height, filter: "clean", marks: [], items: [], original: null, corners: null, wordsAt: 0, words: list, codes: [], changedAt: 0, was: [] });

const CARD = words(["NORTHWIND LLC", 0.05], ["Anna Sample", 0.08], ["Head of Sales"], ["M: +1 (555) 010-0199"], ["Fax 555 010 0100"], ["anna@northwind.example"], ["www.northwind.example"], ["12 Market Street, Suite 4"], ["Springfield, IL 62701"]);

test("reads a business card", () => {
  assert.deepEqual(contactFrom(CARD), {
    name: "Anna Sample",
    job: "Head of Sales",
    company: "NORTHWIND LLC",
    phones: [{ type: "CELL", number: "+1 (555) 010-0199" }, { type: "FAX", number: "555 010 0100" }],
    emails: ["anna@northwind.example"],
    website: "www.northwind.example",
    address: "12 Market Street, Suite 4, Springfield, IL 62701",
  });
});

test("finds the company by its web address when nothing else marks it", () => {
  const contact = contactFrom(words(["Blue Harbor"], ["JAMES T. OAK"], ["Designer"], ["james@blueharbor.example"], ["T 020 7946 0000"]));
  assert.deepEqual([contact.name, contact.company, contact.job], ["James T. Oak", "Blue Harbor", "Designer"]);
  assert.deepEqual(contact.phones, [{ type: "WORK", number: "020 7946 0000" }]);
});

test("leaves out what the card doesn't say", () => {
  const contact = contactFrom(words(["hello@cafe.example"]));
  assert.deepEqual(contact, { name: null, job: null, company: null, phones: [], emails: ["hello@cafe.example"], website: null, address: null });
});

test("writes a contact file any phone can open", () => {
  const card = vCard(contactFrom(CARD));
  assert.ok(card.startsWith("BEGIN:VCARD\r\nVERSION:3.0\r\nN:Sample;Anna;;;\r\nFN:Anna Sample\r\n"));
  assert.ok(card.includes("ORG:NORTHWIND LLC\r\n") && card.includes("TEL;TYPE=CELL:+1 (555) 010-0199\r\n"));
  assert.ok(card.includes("ADR;TYPE=WORK:;;12 Market Street\\, Suite 4\\, Springfield\\, IL 62701;;;;\r\n"));
  assert.ok(card.endsWith("END:VCARD\r\n"));
  const odd = vCard({ name: null, job: "a;b\nTEL:1", company: "Cafe", phones: [], emails: [], website: null, address: null });
  assert.ok(odd.includes("FN:Cafe\r\n") && odd.includes("TITLE:a\\;b\\nTEL:1\r\n"));
});

test("tells a business card from an ID and from other papers", () => {
  assert.equal(guessKind([page(CARD)], []), "card");
  assert.equal(guessKind([page(CARD, 600, 1050)], []), "card");
  assert.equal(guessKind([page(CARD, 1000, 1414)], []), "document");
  assert.equal(guessKind([page(words(["DRIVER LICENSE"], ["DOB 01/02/1990"], ["help@dmv.example"]), 1586, 1000)], []), "id");
  assert.equal(suggestTitle("card", ["Anna Sample"], new Date()), "Anna Sample");
});

test("a code can hold a contact", () => {
  const value = "BEGIN:VCARD\nVERSION:3.0\nN:Sample;Anna\nFN:Anna Sample\nTEL:555 010 0199\nEND:VCARD";
  assert.deepEqual(readCode({ value, format: "qr" }), { type: "contact", name: "Anna Sample", vcard: value });
  assert.equal(readCode({ value: "BEGIN:VCARD\nVERSION:3.0\nEND:VCARD", format: "qr" }).type, "contact");
});
