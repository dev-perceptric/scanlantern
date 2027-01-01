// What a QR code or barcode holds, and what to watch out for before opening a link.
import type { CalendarEvent, Code } from "./types";

export type CodeContent =
  | { readonly type: "link"; readonly url: string; readonly site: string; readonly warnings: readonly string[] }
  | { readonly type: "wifi"; readonly network: string; readonly password: string }
  | { readonly type: "event"; readonly event: CalendarEvent }
  | { readonly type: "message"; readonly text: string; readonly body: string }
  | { readonly type: "contact"; readonly name: string; readonly vcard: string }
  | { readonly type: "email" | "phone" | "place" | "product" | "text"; readonly text: string };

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

const HOUR_MS = 3_600_000;
/** A moment such as "20270301T120000Z", or a whole day such as "20270301". Times without a Z are taken as local. */
function momentIn(text: string): { readonly at: number; readonly allDay: boolean } | null {
  const parts = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(text.trim());
  if (!parts) return null;
  const [year, month, date, hour, minute] = [1, 2, 3, 4, 5].map((index) => Number(parts[index] ?? 0));
  return { at: parts[7] ? Date.UTC(year, month - 1, date, hour, minute) : new Date(year, month - 1, date, hour, minute).getTime(), allDay: parts[4] === undefined };
}

function eventIn(text: string): CalendarEvent | null {
  const lines = text.replace(/\r?\n[ \t]/g, ""); // long lines are folded
  const field = (name: string): string | null => new RegExp(`^${name}(?:;[^:\\r\\n]*)?:(.*)$`, "im").exec(lines)?.[1].trim().replace(/\\n/gi, "\n").replace(/\\(.)/g, "$1") || null;
  const start = momentIn(field("DTSTART") ?? "");
  if (!start) return null;
  const end = momentIn(field("DTEND") ?? "");
  // A whole-day event names the day after its last one.
  const last = end && start.allDay ? new Date(new Date(end.at).getFullYear(), new Date(end.at).getMonth(), new Date(end.at).getDate() - 1).getTime() : end?.at;
  return { title: field("SUMMARY") ?? "Event", start: start.at, end: Math.max(start.at, last ?? start.at + (start.allDay ? 0 : HOUR_MS)), allDay: start.allDay, place: field("LOCATION"), notes: field("DESCRIPTION") };
}

const escaped = (text: string): string => text.replace(/([\\;,:"])/g, "\\$1");
/** What a Wi-Fi code says. Without a password the network is open. */
export const wifiText = (network: string, password: string): string => `WIFI:T:${password ? "WPA" : "nopass"};S:${escaped(network)};${password ? `P:${escaped(password)};` : ""};`;

/** A typed link with its beginning, or null when it isn't one. */
export function linkText(text: string): string | null {
  const full = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  return !/\s/.test(text) && /^https?:\/\/[^/]+\.[^/.]{2,}/i.test(full) && asLink(full) ? full : null;
}

export function readCode({ value, format }: Code): CodeContent {
  const text = value.trim();
  const url = asLink(text);
  if (url) return { type: "link", url: url.href, site: url.hostname, warnings: warningsFor(url, text) };
  if (/^WIFI:/i.test(text)) return { type: "wifi", network: wifiField(text, "S"), password: wifiField(text, "P") };
  if (/^BEGIN:VCARD/i.test(text)) return { type: "contact", name: /^FN[^:\r\n]*:(.+)$/im.exec(text)?.[1].trim() || "Contact", vcard: text };
  const event = /BEGIN:VEVENT/i.test(text) ? eventIn(text) : null;
  if (event) return { type: "event", event };
  const message = /^sms(?:to)?:([^:?]+)(?:[:?](?:body=)?([\s\S]*))?$/i.exec(text);
  if (message) return { type: "message", text: message[1], body: message[2] ?? "" };
  const place = /^geo:(-?[\d.]+,-?[\d.]+)/i.exec(text);
  if (place) return { type: "place", text: place[1] };
  if (/^mailto:/i.test(text)) return { type: "email", text: text.slice("mailto:".length).split("?")[0] };
  if (/^tel:/i.test(text)) return { type: "phone", text: text.slice("tel:".length) };
  return { type: PRODUCT_FORMATS.includes(format) ? "product" : "text", text };
}

/** A name for a code that's kept, or null when nothing in it makes a good one. Names never hold a password. */
export function codeTitle(code: Code): string | null {
  const content = readCode(code);
  if (content.type === "wifi") return content.network;
  if (content.type === "event") return content.event.title;
  if (content.type === "link") return asLink(code.value)?.hostname.replace(/^www\./, "") ?? null;
  return null;
}
