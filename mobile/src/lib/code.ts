// What a QR code or barcode holds, and what to watch out for before opening a link.
import type { Code } from "./types";

export type CodeContent =
  | { readonly type: "link"; readonly url: string; readonly site: string; readonly warnings: readonly string[] }
  | { readonly type: "wifi"; readonly network: string; readonly password: string }
  | { readonly type: "contact"; readonly name: string; readonly vcard: string }
  | { readonly type: "email" | "phone" | "product" | "text"; readonly text: string };

const PRODUCT_FORMATS: readonly string[] = ["ean13", "ean8", "upce", "upca", "itf14"];
const SHORTENERS: readonly string[] = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "ow.ly", "buff.ly", "rebrand.ly", "cutt.ly", "rb.gy", "qrco.de", "shorturl.at", "t.ly", "lnkd.in"];

function warningsFor(url: URL, text: string): readonly string[] {
  const host = url.hostname;
  // Some phones keep special letters in the address as they are, so the written link is checked too.
  const written = /^https?:\/\/([^/?#]*)/i.exec(text)?.[1] ?? "";
  const lookalike = host.split(".").some((part) => part.startsWith("xn--")) || /[^\x20-\x7e]/.test(written);
  return [
    url.protocol === "http:" ? "This link isn't encrypted, so others on the same Wi-Fi could read what you type there." : "",
    url.username || url.password ? `The name before the @ is decoration. This link really goes to ${host}.` : "",
    SHORTENERS.includes(host.replace(/^www\./, "")) ? "This is a short link, so it hides the final address. Check where it goes first." : "",
    /^[\d.]+$|^\[/.test(host) ? "The address is made of numbers instead of a name. Real shops and banks rarely do that." : "",
    lookalike ? "The address uses special letters that can look like others. Compare it with the real one." : "",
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
