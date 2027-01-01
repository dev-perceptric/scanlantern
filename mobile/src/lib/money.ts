// Reading and writing amounts of money.
type Regions = Readonly<Record<string, string>>;

const MONEY_OF: Regions = {
  US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", SG: "SGD", HK: "HKD", TW: "TWD", MX: "MXN", AR: "ARS", CL: "CLP", CO: "COP", BR: "BRL", PE: "PEN",
  GB: "GBP", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", IS: "ISK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", TR: "TRY", UA: "UAH", IL: "ILS",
  JP: "JPY", CN: "CNY", KR: "KRW", IN: "INR", VN: "VND", TH: "THB", ID: "IDR", MY: "MYR", PH: "PHP", AE: "AED", SA: "SAR", KW: "KWD", BH: "BHD", OM: "OMR", JO: "JOD", TN: "TND",
  EG: "EGP", ZA: "ZAR", NG: "NGN", KE: "KES",
  ...Object.fromEntries(["AT", "BE", "BG", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK"].map((region) => [region, "EUR"])),
};
const CODES = [...new Set(Object.values(MONEY_OF))].join("|");
const CODE_BY_AMOUNT = new RegExp(`(?:\\b(${CODES})\\s?\\d|\\d\\s?(${CODES})\\b)`);

const DOLLARS = ["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "TWD", "MXN", "ARS", "CLP", "COP"];
const CROWNS = ["SEK", "NOK", "DKK", "ISK"];
/** Signs that several countries share. The first currency is used when the region doesn't settle it. */
const SIGNS: readonly (readonly [RegExp, readonly string[]])[] = [
  [/R\$/, ["BRL"]], [/€/, ["EUR"]], [/£/, ["GBP"]], [/₫|\d\s?đ/, ["VND"]], [/₩/, ["KRW"]], [/₹/, ["INR"]], [/฿/, ["THB"]], [/₱/, ["PHP"]], [/₺/, ["TRY"]], [/₪/, ["ILS"]], [/₴/, ["UAH"]], [/₦/, ["NGN"]],
  [/\d\s?zł/, ["PLN"]], [/\d\s?Kč/, ["CZK"]], [/Rp\.?\s?\d/, ["IDR"]], [/\bRM\s?\d/, ["MYR"]], [/[¥￥]/, ["JPY", "CNY"]], [/\d\s?kr\b|\bkr\.?\s?\d/i, CROWNS], [/\$/, DOLLARS],
];

const NO_CENTS = ["JPY", "KRW", "VND", "CLP", "ISK", "IDR"];
const THOUSANDTHS = ["KWD", "BHD", "OMR", "JOD", "TND"];
const decimalsOf = (currency: string | null): number => (currency && NO_CENTS.includes(currency) ? 0 : currency && THOUSANDTHS.includes(currency) ? 3 : 2);

/** The currency printed in the text, or null. */
export function printedCurrency(text: string, region: string): string | null {
  const home = MONEY_OF[region] ?? null;
  const code = CODE_BY_AMOUNT.exec(text);
  if (code) return code[1] ?? code[2];
  const shared = SIGNS.find(([sign]) => sign.test(text))?.[1];
  if (!shared) return null;
  return home && shared.includes(home) ? home : shared[0];
}

/** The currency printed on the paper, or the usual one where the phone is set to. */
export const findCurrency = (rows: readonly string[], region: string): string | null => printedCurrency(rows.join("\n"), region) ?? MONEY_OF[region] ?? null;

const AMOUNTS = /\d{1,3}(?: \d{3})+,\d{2}(?!\d)|\d[\d.,']*/g;

/** The last amount in the text. Stores put the price at the end of the row. */
export function readAmount(text: string, currency: string | null): number | null {
  const found = [...text.matchAll(AMOUNTS)].filter((match) => text[match.index + match[0].length] !== "%").pop()?.[0].replace(/[.,']+$/, "");
  if (!found) return null;
  const cents = (decimalsOf(currency) === 3 ? /[.,](\d{1,3})$/ : /[.,](\d{1,2})$/).exec(found);
  const whole = (cents ? found.slice(0, cents.index) : found).replace(/\D/g, "");
  return Number(`${whole}.${cents?.[1] ?? 0}`);
}

/** True for an amount written as money back: "-5.00", "5.00-" or "(5.00)". */
export const isMinus = (text: string): boolean => /(?:^|\s)[-−–]\s?\p{Sc}?\s?\d[\d.,]*\D*$|\d[-−]\s*$|\(\p{Sc}?\s?\d[\d.,]*\)\s*$|\p{Sc}[-−]\d[\d.,]*\s*$/u.test(text);

export const hasCents = (text: string): boolean => /\d[.,]\d{2}(?!\d)/.test(text);

/** Without a sign or thousands marks, for spreadsheets and for typing in. */
export const plainAmount = (amount: number, currency: string | null): string => amount.toFixed(decimalsOf(currency));

/** Adds amounts without the tiny errors computers make with cents. */
export const addUp = (amounts: readonly number[], currency: string | null): number => Number(plainAmount(amounts.reduce((sum, amount) => sum + amount, 0), currency));

export function money(amount: number, currency: string | null): string {
  try {
    return currency ? amount.toLocaleString(undefined, { style: "currency", currency }) : plainAmount(amount, currency);
  } catch {
    return `${plainAmount(amount, currency)} ${currency}`; // a code the phone doesn't know
  }
}
