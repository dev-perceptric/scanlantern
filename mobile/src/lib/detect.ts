// Works out what was scanned. A wrong guess costs little: the kind can be changed on the scan.
import { looksLikeCard } from "./contact";
import { findMrz } from "./mrz";
import { linesOf } from "./page";
import { looksLikeReceipt } from "./receipt";
import type { Code, Kind, Page } from "./types";

/** Bank and ID cards are 85.60 by 53.98 mm. */
const CARD_RATIO = 85.6 / 53.98;
const RATIO_SLACK = 0.12;
const MAX_ID_PAGES = 2;
/** A page with a code and fewer words than this is about the code. */
const FEW_WORDS = 12;
/** A passport's photo page says "passport" and names its fields. Longer papers with those words are forms. */
const PASSPORT_FIELDS = /\b(surname|given names?|nationality|place of birth|date of (birth|issue|expiry))\b/i;
const MAX_PASSPORT_WORDS = 100;
const ID_WORDS = /\b(passport|licen[cs]e|identity|identification|national id|residen(t|ce) permit|personalausweis|f[uü]hrerschein|dni|carte nationale|permis de conduire|date of birth|dob)\b/i;

const cardShaped = ({ width, height }: Page): boolean => Math.abs(Math.max(width, height) / Math.min(width, height) - CARD_RATIO) < RATIO_SLACK;

export function guessKind(pages: readonly Page[], codes: readonly Code[]): Kind {
  const lines = pages.flatMap((page) => linesOf(page.words));
  const words = pages.reduce((count, page) => count + page.words.length, 0);
  if (pages.length <= MAX_ID_PAGES) {
    const text = lines.join(" ");
    if (findMrz(lines)) return "id";
    if (words < MAX_PASSPORT_WORDS && /\bpassport\b/i.test(text) && PASSPORT_FIELDS.test(text)) return "id";
    if (pages.every(cardShaped) && ID_WORDS.test(text)) return "id";
    if (pages.length && looksLikeCard(pages[0].words, pages[0].width, pages[0].height)) return "card";
  }
  if (pages.length === 1 && codes.length && words < FEW_WORDS) return "code";
  return pages.length && looksLikeReceipt(pages[0].words, pages[0].height / pages[0].width) ? "receipt" : "document";
}
