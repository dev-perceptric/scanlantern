import { test } from "node:test";
import assert from "node:assert/strict";
import { codeTitle, linkText, readCode, wifiText } from "../src/lib/code";

const warnings = (value: string): string => {
  const code = readCode({ value, format: "qr" });
  return code.type === "link" ? code.warnings.join(" ") : "";
};

test("a known address used as decoration is pointed out, with the real one", () => {
  assert.match(warnings("https://paypal.com.login-check.ru/a"), /paypal\.com.*login-check\.ru/);
  assert.match(warnings("https://www.mybank.co.uk.verify.example/"), /mybank\.co\.uk.*verify\.example/);
  assert.match(warnings("https://paypal.secure-pages.example/"), /PayPal.*secure-pages\.example/);
  assert.match(warnings("https://paypal-login.com/"), /PayPal.*paypal-login\.com/);
  assert.match(warnings("https://paypa1.com/"), /looks a lot like PayPal/);
  assert.match(warnings("https://rnicrosoft.com/"), /looks a lot like Microsoft/);
});

test("other things to know before opening a link", () => {
  assert.match(warnings("https://example.com:8443/"), /unusual/);
  assert.match(warnings("https://example.com/app/update.apk"), /download/);
});

test("ordinary addresses get no warning", () => {
  for (const link of ["https://www.paypal.com/signin", "https://paypal.com.br/", "https://www.amazon.co.uk/dp/1", "https://pineapple.example/", "https://shop.example.co.uk/menu", "https://docs.google.com/a", "https://www.dhl.de/", "https://example.com/menu.pdf", "https://news.example.org/com/net"]) assert.equal(warnings(link), "", link);
});

test("an event code gives a calendar event", () => {
  const event = (...lines: string[]) => readCode({ value: ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n"), format: "qr" });
  const timed = event("SUMMARY:Team lunch\\, all welcome", "DTSTART:20270301T120000Z", "DTEND:20270301T130000Z", "LOCATION:Cafe");
  assert.deepEqual(timed, { type: "event", event: { title: "Team lunch, all welcome", start: Date.UTC(2027, 2, 1, 12), end: Date.UTC(2027, 2, 1, 13), allDay: false, place: "Cafe", notes: null } });
  const whole = event("SUMMARY:Fair", "DTSTART;VALUE=DATE:20270301", "DTEND;VALUE=DATE:20270303");
  const day = (date: number): number => new Date(2027, 2, date).getTime();
  assert.deepEqual(whole.type === "event" && [whole.event.start, whole.event.end, whole.event.allDay], [day(1), day(2), true]);
  assert.equal(event("SUMMARY:No date").type, "text");
});

test("message and place codes are understood", () => {
  assert.deepEqual(readCode({ value: "SMSTO:+15550100:Hi there", format: "qr" }), { type: "message", text: "+15550100", body: "Hi there" });
  assert.deepEqual(readCode({ value: "geo:52.52,13.405?z=5", format: "qr" }), { type: "place", text: "52.52,13.405" });
});

test("codes we make are read back the same", () => {
  assert.deepEqual(readCode({ value: wifiText('Café; "Bar"', "p:a\\ss"), format: "qr" }), { type: "wifi", network: 'Café; "Bar"', password: "p:a\\ss" });
  assert.deepEqual(readCode({ value: wifiText("Open", ""), format: "qr" }), { type: "wifi", network: "Open", password: "" });
  assert.equal(linkText("example.com/menu"), "https://example.com/menu");
  assert.equal(linkText("http://example.com"), "http://example.com");
  assert.equal(linkText("not a link"), null);
});

test("a kept code is named after what it holds", () => {
  const name = (value: string): string | null => codeTitle({ value, format: "qr" });
  assert.equal(name(wifiText("Cafe Guest", "latte123")), "Cafe Guest");
  assert.equal(name("BEGIN:VEVENT\nSUMMARY:Team lunch\nDTSTART:20270301\nEND:VEVENT"), "Team lunch");
  assert.equal(name("https://www.example.com/menu?x=1"), "example.com");
  assert.equal(name("just some words"), null);
});
