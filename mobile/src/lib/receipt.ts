// Reads the shop, date and total from a receipt's words. Anything unclear is left empty for the person to fill in.
import { addUp, findCurrency, hasCents, isMinus, printedCurrency, readAmount } from "./money";
import { calmCase, linePlaces, type Line } from "./page";
import type { Category, Receipt, Word } from "./types";

const middleOf = ({ top, height }: Line): number => top + height / 2;

/** The printed rows, top to bottom. "Total" and its price are read as two lines, so lines at the same height are joined. */
export function rowsOf(words: readonly Word[]): readonly string[] {
  const rows: Line[][] = [];
  for (const line of [...linePlaces(words)].sort((a, b) => middleOf(a) - middleOf(b))) {
    const first = rows.at(-1)?.[0];
    if (first && middleOf(line) - middleOf(first) < Math.min(first.height, line.height) / 2) rows.at(-1)?.push(line);
    else rows.push([line]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x).map(({ text }) => text).join(" "));
}

const TOTAL = /\btotale?s?\b|\b(amount|balance) (due|payable)\b|\bto pay\b|\ba pagar\b|\bimporte\b(?=.*\d)|\b(summe|gesamt(betrag|summe)?|zu zahlen|montant|te betalen|totaal|razem|suma|summa)\b|t[oổ]ng c[oộ]ng|th[aà]nh ti[eề]n|合計|总计|總計|合计|お会計|합계/i;
const OTHER_TOTAL = /sub.?total|sous.?total|zwischensumme|savings?|saved|discount|points|rewards?|earned|before|tendered|\bnet\b|\bexcl|\bpaid\b|\b(cash|change|tip|saldo)\b|\b(ytd|year|month|week|to date|spent|lifetime)\b|\bnumber of\b/i;
const TAX = /\b(tax(es)?|vat|gst|hst|tva|iva|mwst|ust|btw|moms|pst|qst)\b/i;
const WITH_TAX = /\binc|\bttc\b|\binkl/i;
const COUNT = /\b(items?|qty|articles?|pieces?)\b/i;
const LESS = /\b(discount|coupon|voucher|promo(tion)?|less|rabatt|remise|descuento|sconto|korting)\b|gi[aả]m gi[aá]|割引/i;

const isTotal = (row: string): boolean => TOTAL.test(row) && !OTHER_TOTAL.test(row) && (!TAX.test(row) || WITH_TAX.test(row)) && (!COUNT.test(row) || hasCents(row));

interface FoundTotal {
  readonly amount: number;
  /** The row it was on, with the next row when the amount was there. */
  readonly text: string;
}

/** What was paid. Tips and service raise the first total, and only a discount lowers it. */
function findTotal(rows: readonly string[], currency: string | null): FoundTotal | null {
  let paid: FoundTotal | null = null;
  let cheaper = false;
  for (const [index, row] of rows.entries()) {
    if (LESS.test(row)) cheaper = true;
    if (!isTotal(row)) continue;
    const next = rows[index + 1] ?? "";
    const here = readAmount(row, currency);
    const amount = here ?? (/\p{L}{4}/u.test(next) ? null : readAmount(next, currency));
    if (amount === null || (paid && amount <= paid.amount && !(cheaper && amount > 0))) continue;
    paid = { amount, text: here === null ? next : row };
    cheaper = false;
  }
  return paid;
}

export const readTotal = (rows: readonly string[], currency: string | null): number | null => findTotal(rows, currency)?.amount ?? null;

/** A row that calls the whole paper a refund, and isn't about the rules for one. */
const REFUND = /^\W*(refund(ed)?|refund (total|receipt)|total refund|return receipt|credit note|gutschrift|erstattung|remboursement|reembolso|devoluci[oó]n|rimborso|ho[aà]n ti[eề]n|返金)\W*$/i;
const isRefund = (rows: readonly string[], { text }: FoundTotal): boolean => isMinus(text) || /\brefund\b/i.test(text) || rows.some((row) => REFUND.test(row));

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_ENDS = ["uary", "ruary", "ch", "il", "", "e", "y", "ust", "t(?:ember)?", "ober", "ember", "ember"];
const MONTH = `(${MONTHS.map((month, index) => `${month}(?:${MONTH_ENDS[index]})?`).join("|")})\\.?`;
const monthOf = (name: string): number => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
const MONTH_FIRST = ["US", "PH"];

/** How far from today a date can be. */
export interface Years {
  readonly back: number;
  readonly ahead: number;
}
const PAST: Years = { back: 20, ahead: 0 };
const DAY_MS = 86_400_000;
const DAYS_IN_YEAR = 366;

const two = (value: number): string => String(value).padStart(2, "0");
/** A day as "2026-12-05", in the phone's own time. */
export const dayKey = (at: Date): string => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;

function day(year: number, month: number, date: number, today: Date, { back, ahead }: Years): string | null {
  const full = year < 100 ? year + 2000 : year;
  const at = new Date(full, month - 1, date);
  const real = at.getMonth() === month - 1 && at.getDate() === date;
  const likely = at.getTime() < today.getTime() + DAY_MS * (1 + ahead * DAYS_IN_YEAR) && full > today.getFullYear() - back;
  return real && likely ? dayKey(at) : null;
}

/** Finds a date that exists and has already happened, or that comes within some years. */
export function readDate(text: string, region: string, today: Date, years: Years = PAST): string | null {
  const iso = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (iso) return day(Number(iso[1]), Number(iso[2]), Number(iso[3]), today, years);
  const named = new RegExp(`\\b(\\d{1,2})[ .-]*${MONTH}[ ,.'-]*(\\d{4}|\\d{2})\\b`, "i").exec(text);
  if (named) return day(Number(named[3]), monthOf(named[2]), Number(named[1]), today, years);
  const american = new RegExp(`\\b${MONTH} *(\\d{1,2})(?:st|nd|rd|th)?[ ,.']+(\\d{4}|\\d{2})\\b`, "i").exec(text);
  if (american) return day(Number(american[3]), monthOf(american[1]), Number(american[2]), today, years);
  const numbers = /\b(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})\b/.exec(text);
  if (!numbers) return null;
  const [first, second, year] = [Number(numbers[1]), Number(numbers[3]), Number(numbers[4])];
  const dayFirst = day(year, second, first, today, years);
  const monthFirst = day(year, first, second, today, years);
  return MONTH_FIRST.includes(region) && numbers[2] !== "." ? (monthFirst ?? dayFirst) : (dayFirst ?? monthFirst);
}

const TOP_ROWS = 8;
const MIN_LETTERS = 3;
const NOT_A_SHOP = /^(receipt|invoice|tax invoice|sales receipt|welcome.*|thank.*|customer copy|order.*|table.*)$|www\.|https?:|@|\.com\b|\b(tel|phone|fax)\b|^\d+\w? .*\b(street|st|road|rd|avenue|ave|lane|ln|drive|dr|blvd|way)\b/i;

/** The first row near the top that reads like a name. */
export function shopOf(rows: readonly string[]): string | null {
  const name = rows.slice(0, TOP_ROWS).find((row) => {
    const letters = (row.match(/\p{L}/gu) ?? []).length;
    return letters >= MIN_LETTERS && letters * 2 > row.replace(/\s/g, "").length && !NOT_A_SHOP.test(row.trim());
  });
  return name ? calmCase(name) : null;
}

/** Dates about something else, such as when to bring it back. */
const OTHER_DATE = /\b(since|member|returns?|exchanges?|until|valid|expir\w*|exp|best before|born|birth|dob|due|bis|hasta|jusqu)\b/i;
const SALE_DATE = /\b\d{1,2}:\d{2}\b|\b(date|datum|fecha|data)\b|ng[aà]y/i;

/** The day it was bought. A date with a time next to it is the surest. */
function saleDate(rows: readonly string[], region: string, today: Date): string | null {
  const dated = rows.filter((row) => !OTHER_DATE.test(row)).flatMap((row) => {
    const date = readDate(row, region, today);
    return date ? [{ date, sure: SALE_DATE.test(row) }] : [];
  });
  return (dated.find(({ sure }) => sure) ?? dated[0])?.date ?? null;
}

const NO_TAX = /\b(invoice|number|no|id|reg|exempt|free|before|excl\w*|net)\b|#/i;
/** No country asks for more, so a larger amount is something else. */
const MAX_TAX = 0.35;

/** The tax inside the total. Some places print two or more, such as a national and a local one. */
function readTax(rows: readonly string[], currency: string | null, total: number | null): number | null {
  const own = rows.filter((row) => TAX.test(row) && !isTotal(row) && !NO_TAX.test(row) && hasCents(row)).flatMap((row) => readAmount(row, currency) ?? []);
  const tax = addUp(own, currency);
  return own.length && total !== null && tax <= total * MAX_TAX ? tax : null;
}

const CATEGORY_SIGNS: readonly (readonly [Category, RegExp])[] = [
  ["lodging", /\b(hotel|hostel|motel|inn|resort|airbnb|check.?out|nights?)\b/i],
  ["fuel", /\b(shell|esso|exxon|chevron|texaco|petrol|gasoline|unleaded|diesel|fuel|tankstelle|supercharger)\b/i],
  ["travel", /\b(taxi|cab|uber|lyft|grab|airlines?|airways|flight|boarding|train|railway|metro|bus|parking|toll|car rental|ferry)\b/i],
  ["health", /\b(pharmacy|apotheke|pharmacie|farmacia|chemist|drugstore|clinic|dental|dentist|doctor|hospital|optician|walgreens|cvs)\b/i],
  ["food", /\b(restaurant|caf[eé]|coffee|espresso|latte|bistro|bar|grill|pizza|pizzeria|burger|sushi|diner|bakery|b[äa]ckerei|kitchen|pub|starbucks|mcdonald'?s|trattoria|brasserie|server)\b|qu[aá]n|nh[aà] h[aà]ng/i],
  ["groceries", /\b(supermarket|grocer(y|ies)|market|foods|lidl|aldi|tesco|walmart|kroger|safeway|rewe|edeka|carrefour|whole foods|trader joe'?s|costco)\b/i],
  ["office", /\b(office|stationery|staples|paper|printer|toner|software|hosting|postage|post office)\b/i],
  ["shopping", /\b(clothing|fashion|shoes|electronics|books?(store|shop)?|ikea|zara|h&m|apple store|best buy|hardware)\b/i],
];
/** The shop's own name says more than what it sells. */
const NAME_ROWS = 3;

/** What kind of spending this looks like, or null when nothing gives it away. */
export function guessCategory(rows: readonly string[]): Category | null {
  const [name, all] = [rows.slice(0, NAME_ROWS).join("\n"), rows.join("\n")];
  return (CATEGORY_SIGNS.find(([, sign]) => sign.test(name)) ?? CATEGORY_SIGNS.find(([, sign]) => sign.test(all)))?.[0] ?? null;
}

export function readReceipt(rows: readonly string[], region: string, today: Date): Receipt {
  const usual = findCurrency(rows, region);
  const found = findTotal(rows, usual);
  const total = found && (isRefund(rows, found) ? -found.amount : found.amount);
  return { date: saleDate(rows, region, today), total, tax: readTax(rows, usual, found?.amount ?? null), category: guessCategory(rows), currency: (found && printedCurrency(found.text, region)) ?? usual };
}

const OTHER_PAPERS = /\b(invoice|agreement|contract|statement|quote|quotation|estimate|rechnung|facture)\b/i;
const SHOP_WORDS = [/\breceipt\b/i, /sub.?total/i, TAX, /\b(visa|mastercard|amex|debit|credit|contactless)\b/i, /\b(cash|change|tendered)\b/i, /\bthank you\b|\bdanke\b|\bmerci\b|\bgracias\b|c[aả]m [oơ]n/i, /\b(cashier|till|register|server|kasse|bon|ticket)\b/i];
const TALL = 1.9;
const MIN_SIGNS = 2;

/** True for a paper with a total and at least two signs of a shop. */
export function looksLikeReceipt(words: readonly Word[], shape: number): boolean {
  const rows = rowsOf(words);
  const text = rows.join("\n");
  if (OTHER_PAPERS.test(text) || readTotal(rows, null) === null) return false;
  return SHOP_WORDS.filter((sign) => sign.test(text)).length + (shape > TALL ? 1 : 0) >= MIN_SIGNS;
}

/** The country the phone is set to, such as "US". */
export const phoneRegion = (): string => /-([A-Z]{2})\b/.exec(Intl.DateTimeFormat().resolvedOptions().locale)?.[1] ?? "";
