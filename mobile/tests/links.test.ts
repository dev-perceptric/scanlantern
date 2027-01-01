import { test } from "node:test";
import assert from "node:assert/strict";
import { readCode } from "../src/lib/code";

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
