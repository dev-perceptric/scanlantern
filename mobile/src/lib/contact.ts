// Reads a business card. What we can't place is left out, and the person checks the rest in Apple's own contact form.
import { csv } from "./csv";
import { calmCase, hiddenWords, linePlaces, shareableWords, wordList } from "./page";
import type { Contact, Phone, Scan, Word } from "./types";

export const PHONE_LABEL = { CELL: "Mobile", WORK: "Phone", FAX: "Fax" } as const;

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const WEBSITE = /(?:https?:\/\/|www\.)[^\s,]+|\b[a-z\d-]+(?:\.[a-z\d-]+)*\.(?:com|net|org|io|co|app|dev|info|biz|eu|uk|de|fr|es|it|nl|ca|au|vn)(?:\/\S*)?(?![\w.])/i;
const NUMBER = /\+?\(?\d[\d\s().-]{5,}\d/g;
/** Keeps the lines of two pages apart. */
const PAGE_LINES = 1000;
const MIN_DIGITS = 7;
const MAX_DIGITS = 15;
const COMPANY = /\b(inc|llc|ltd|limited|corp|corporation|company|co|group|gmbh|ag|s\.?a\.?|sarl|bv|plc|studio|agency|partners|associates|bank|university|hospital|clinic|jsc)\b\.?/i;
const JOB = /\b(manager|director|engineer|developer|designer|founder|owner|president|chair|chief|c[etfom]o|head|lead|sales|marketing|consultant|advisor|adviser|analyst|architect|attorney|lawyer|accountant|agent|broker|assistant|associate|executive|officer|specialist|coordinator|representative|professor|doctor|dentist|nurse|teacher|photographer|editor|producer|technician|realtor|partner|vp)\b/i;
const STREET = /\b(street|st|road|rd|avenue|ave|lane|ln|drive|dr|blvd|boulevard|way|suite|floor|unit|box|square|plaza|stra(ss|ß)e|rue|calle|via)\b|\p{L}stra(ss|ß)e\b/iu;
const POSTCODE = /\b[A-Z]{2} \d{5}\b|\b\d{4,5} \p{Lu}\p{L}+|\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/u;
const NAME = /^(?:\p{Lu}[\p{L}'’.-]*)(?: \p{L}[\p{L}'’.-]*){1,3}$/u;

const letters = (text: string): string => text.normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase();
/** "ANNA SAMPLE" as "Anna Sample". */
const nameCase = (text: string): string => (text === text.toUpperCase() ? text.toLowerCase().replace(/(^|[\s'’.-])\p{L}/gu, (start) => start.toUpperCase()) : text);

function phonesIn(text: string): readonly Phone[] {
  return [...text.matchAll(NUMBER)].flatMap((match) => {
    const number = match[0].trim();
    const digits = number.replace(/\D/g, "").length;
    if (digits < MIN_DIGITS || digits > MAX_DIGITS) return [];
    const label = text.slice(0, match.index).split(/[|,/]/).pop() ?? "";
    return [{ number, type: /\bf(ax)?\b/i.test(label) ? "FAX" : /\b(m|c|mob(ile)?|cell|handy)\b/i.test(label) ? "CELL" : "WORK" } as const];
  });
}

export function contactFrom(words: readonly Word[]): Contact {
  const lines = linePlaces(words);
  const all = lines.map(({ text }) => text);
  const emails = all.flatMap((text) => text.match(EMAIL) ?? []);
  const withoutEmails = all.map((text) => text.replace(EMAIL, " "));
  const website = withoutEmails.map((text) => WEBSITE.exec(text)?.[0]).find(Boolean) ?? null;
  const isAddress = (text: string): boolean => POSTCODE.test(text) || (/\d/.test(text) && STREET.test(text));
  const phones = withoutEmails.filter((text) => !isAddress(text)).flatMap(phonesIn);
  const address = withoutEmails.filter(isAddress).join(", ") || null;

  // What's left is the person, their job and the company.
  const left = lines.filter(({ text }) => !text.match(EMAIL) && !WEBSITE.test(text) && !isAddress(text) && !/\d{3}/.test(text) && letters(text).length > 1);
  const job = left.find(({ text }) => JOB.test(text) && !/\b(llc|inc|ltd|gmbh|plc)\b/i.test(text));
  const site = letters((emails[0]?.split("@")[1] ?? website?.replace(/^(https?:\/\/)?(www\.)?/, "") ?? "").split(".")[0]);
  const rest = left.filter((line) => line !== job);
  const company = rest.find(({ text }) => site.length > 2 && letters(text).startsWith(site)) ?? rest.find(({ text }) => COMPANY.test(text));
  const user = letters(emails[0]?.split("@")[0] ?? "");
  const score = ({ text, height }: (typeof lines)[number]): number => height + (text.split(" ").some((part) => letters(part).length > 2 && user.includes(letters(part))) ? 1 : 0);
  const name = rest.filter((line) => line !== company && NAME.test(line.text)).sort((a, b) => score(b) - score(a)).at(0);

  return { name: name ? nameCase(name.text) : null, job: job ? calmCase(job.text) : null, company: company?.text ?? null, phones, emails, website, address };
}

/** What a card scan says: what the person typed, or else what's on the page. Words blacked out since then are left out. */
export function contactOf(scan: Pick<Scan, "contact" | "pages">): Contact {
  const { contact, pages } = scan;
  if (!contact) return contactFrom(pages.flatMap((page, index) => shareableWords(page).map((word) => ({ ...word, line: word.line + index * PAGE_LINES }))));
  const hidden = hiddenWords(pages);
  const open = (text: string): boolean => !wordList(text).some((word) => hidden.has(word));
  const kept = (text: string | null): string | null => (text !== null && open(text) ? text : null);
  return { name: kept(contact.name), job: kept(contact.job), company: kept(contact.company), phones: contact.phones.filter(({ number }) => open(number)), emails: contact.emails.filter(open), website: kept(contact.website), address: kept(contact.address) };
}

/** What to call the card in the list. */
export const contactTitle = ({ name, company }: Contact): string | null => name ?? company;

const plain = (text: string): string => text.replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");

/** The contact as a vCard, the file format phones and computers share. */
export function vCard({ name, job, company, phones, emails, website, address }: Contact): string {
  const parts = (name ?? "").split(" ");
  const last = parts.length > 1 ? (parts.pop() ?? "") : "";
  const rows = [
    `N:${plain(last)};${plain(parts.join(" "))};;;`,
    `FN:${plain(name ?? company ?? emails[0] ?? phones[0]?.number ?? "Contact")}`,
    company && `ORG:${plain(company)}`,
    job && `TITLE:${plain(job)}`,
    ...phones.map(({ type, number }) => `TEL;TYPE=${type}:${plain(number)}`),
    ...emails.map((email) => `EMAIL;TYPE=INTERNET:${plain(email)}`),
    website && `URL:${plain(website)}`,
    address && `ADR;TYPE=WORK:;;${plain(address)};;;;`,
  ];
  return ["BEGIN:VCARD", "VERSION:3.0", ...rows.filter(Boolean), "END:VCARD", ""].join("\r\n");
}

const MAX_CARD_WORDS = 60;
/** From square-ish European cards to long American ones. */
const CARD_SHAPE = { min: 1.45, max: 1.95 } as const;

export function looksLikeCard(words: readonly Word[], width: number, height: number): boolean {
  const shape = Math.max(width, height) / Math.min(width, height);
  if (shape < CARD_SHAPE.min || shape > CARD_SHAPE.max || words.length > MAX_CARD_WORDS) return false;
  const { name, company, phones, emails, website } = contactFrom(words);
  return Boolean(name ?? company) && [phones.length, emails.length, website].filter(Boolean).length > 1;
}

/** One row for each card. */
export const cardsCsv = (contacts: readonly Contact[]): string =>
  csv([["Name", "Job", "Company", "Phone", "Email", "Website", "Address"], ...contacts.map(({ name, job, company, phones, emails, website, address }) => [name ?? "", job ?? "", company ?? "", phones.map(({ number }) => number).join(" / "), emails.join(" / "), website ?? "", address ?? ""])]);
