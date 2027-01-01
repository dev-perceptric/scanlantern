// What a QR code or barcode holds, and what to watch out for before opening a link.
import type { Code } from "./types";

export type CodeContent =
  | { readonly type: "link"; readonly url: string; readonly site: string; readonly warnings: readonly string[] }
  | { readonly type: "wifi"; readonly network: string; readonly password: string }
  | { readonly type: "contact"; readonly name: string; readonly vcard: string }
  | { readonly type: "email" | "phone" | "product" | "text"; readonly text: string };

const PRODUCT_FORMATS: readonly string[] = ["ean13", "ean8", "upce", "upca", "itf14"];
const SHORTENERS: readonly string[] = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "ow.ly", "buff.ly", "rebrand.ly", "cutt.ly", "rb.gy", "qrco.de", "shorturl.at", "t.ly", "lnkd.in"];

/** Names that fake links often borrow, with the addresses that are really theirs. */
const BRANDS: Readonly<Record<string, { readonly name: string; readonly also?: readonly string[] }>> = {
  paypal: { name: "PayPal", also: ["paypal-community.com"] }, apple: { name: "Apple" }, icloud: { name: "iCloud" }, google: { name: "Google" }, microsoft: { name: "Microsoft", also: ["microsoftonline.com"] },
  amazon: { name: "Amazon" }, netflix: { name: "Netflix" }, facebook: { name: "Facebook" }, instagram: { name: "Instagram" }, whatsapp: { name: "WhatsApp" }, linkedin: { name: "LinkedIn" },
  dhl: { name: "DHL" }, fedex: { name: "FedEx" }, usps: { name: "USPS" }, ups: { name: "UPS" }, ebay: { name: "eBay" }, chase: { name: "Chase" }, wellsfargo: { name: "Wells Fargo" }, coinbase: { name: "Coinbase" }, binance: { name: "Binance" },
};
/** Too short to compare letter by letter without false alarms. */
const MIN_COMPARE = 5;
/** Endings with two parts, such as ".co.uk". */
const SECOND_LEVEL: readonly string[] = ["co", "com", "org", "net", "gov", "ac", "edu"];
const WORLD_ENDINGS: readonly string[] = ["com", "net", "org", "gov", "edu"];
const DOWNLOADS = /\.(?:apk|exe|msi|dmg|pkg|zip|rar|7z|iso|bat|scr|mobileconfig|ipa|jar)$/i;

/** The part of an address that someone had to register. It decides who you're really visiting. */
function ownerOf(host: string): string {
  const parts = host.split(".");
  const two = parts.length > 2 && parts[parts.length - 1].length === 2 && SECOND_LEVEL.includes(parts[parts.length - 2]);
  return parts.slice(two ? -3 : -2).join(".");
}

/** Undoes common swaps, such as a 1 for an l. */
const plainLetters = (text: string): string => text.replace(/0/g, "o").replace(/1/g, "l").replace(/3/g, "e").replace(/5/g, "s").replace(/rn/g, "m").replace(/vv/g, "w");

/** Points out a borrowed name in front of, or inside, somebody else's address. */
function borrowedName(host: string): string {
  const owner = ownerOf(host);
  const front = host.slice(0, -owner.length - 1).split(".").filter((part) => part && part !== "www");
  const end = front.findIndex((part, index) => index > 0 && WORLD_ENDINGS.includes(part) || (index > 1 && part.length === 2 && SECOND_LEVEL.includes(front[index - 1])));
  if (end > 0) {
    const last = front[end + 1]?.length === 2 && SECOND_LEVEL.includes(front[end]) ? end + 1 : end;
    return `This address starts like ${front.slice(0, last + 1).join(".")}, but the end is what counts. It really goes to ${owner}.`;
  }
  const label = owner.split(".")[0];
  for (const [brand, { name, also = [] }] of Object.entries(BRANDS)) {
    if (label === brand || also.includes(owner)) return "";
    if (front.some((part) => part.split("-").includes(brand)) || label.split("-").includes(brand)) return `This link uses the name ${name}, but it goes to ${owner}. Make sure that site belongs to ${name}.`;
    if (brand.length >= MIN_COMPARE && plainLetters(label) === plainLetters(brand)) return `${owner} looks a lot like ${name}, but it's spelled differently. It may be a fake.`;
  }
  return "";
}

function warningsFor(url: URL, text: string): readonly string[] {
  const host = url.hostname;
  // Some phones keep special letters in the address as they are, so the written link is checked too.
  const written = /^https?:\/\/([^/?#]*)/i.exec(text)?.[1] ?? "";
  const lookalike = host.split(".").some((part) => part.startsWith("xn--")) || /[^\x20-\x7e]/.test(written);
  const numbers = /^[\d.]+$|^\[/.test(host);
  return [
    numbers ? "" : borrowedName(host),
    url.protocol === "http:" ? "This link isn't encrypted, so others on the same Wi-Fi could read what you type there." : "",
    url.username || url.password ? `The name before the @ is decoration. This link really goes to ${host}.` : "",
    SHORTENERS.includes(host.replace(/^www\./, "")) ? "This is a short link, so it hides the final address. Check where it goes first." : "",
    numbers ? "The address is made of numbers instead of a name. Real shops and banks rarely do that." : "",
    lookalike ? "The address uses special letters that can look like others. Compare it with the real one." : "",
    url.port ? `This link uses an unusual entrance to the site, number ${url.port}. Ordinary sites rarely need that.` : "",
    DOWNLOADS.test(url.pathname) ? "This link starts a download. Only open it if you asked for this file." : "",
  ].filter(Boolean);
}

function asLink(value: string): URL | null {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** One field of a Wi-Fi code. Special characters have a backslash in front, and some codes put quote marks around the whole field. */
function wifiField(value: string, name: string): string {
  const found = new RegExp(`(?:^WIFI:|;)${name}:(?:"((?:\\\\.|[^"\\\\])+)"(?=;|$)|((?:\\\\.|[^;\\\\])*))`, "i").exec(value);
  return (found?.[1] ?? found?.[2] ?? "").replace(/\\(.)/g, "$1");
}

export function readCode({ value, format }: Code): CodeContent {
  const text = value.trim();
  const url = asLink(text);
  if (url) return { type: "link", url: url.href, site: url.hostname, warnings: warningsFor(url, text) };
  if (/^WIFI:/i.test(text)) return { type: "wifi", network: wifiField(text, "S"), password: wifiField(text, "P") };
  if (/^BEGIN:VCARD/i.test(text)) return { type: "contact", name: /^FN[^:\r\n]*:(.+)$/im.exec(text)?.[1].trim() || "Contact", vcard: text };
  if (/^mailto:/i.test(text)) return { type: "email", text: text.slice("mailto:".length).split("?")[0] };
  if (/^tel:/i.test(text)) return { type: "phone", text: text.slice("tel:".length) };
  return { type: PRODUCT_FORMATS.includes(format) ? "product" : "text", text };
}
