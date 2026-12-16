import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PAGE, isApiAccess, KEY_PREFIX, MAX_PAGE, paging } from "../src/lib/public-api";
import { PLANS } from "../src/lib/plans";
import { scannerIps, SCAN_USER_AGENT } from "../src/lib/scanner-info";

const page = (query: string): { readonly limit: number; readonly offset: number } => paging(new URL(`https://scanlantern.com/api/v1/findings${query}`));

test("paging uses safe defaults and caps the page size", () => {
  assert.deepEqual(page(""), { limit: DEFAULT_PAGE, offset: 0 });
  assert.deepEqual(page("?limit=5&offset=10"), { limit: 5, offset: 10 });
  assert.deepEqual(page("?limit=99999"), { limit: MAX_PAGE, offset: 0 });
  assert.deepEqual(page("?limit=0&offset=-4"), { limit: 1, offset: 0 });
  assert.deepEqual(page("?limit=abc&offset=x"), { limit: DEFAULT_PAGE, offset: 0 });
});

test("only read and write are API access levels", () => {
  assert.equal(isApiAccess("read"), true);
  assert.equal(isApiAccess("write"), true);
  assert.equal(isApiAccess("admin"), false);
  assert.equal(KEY_PREFIX, "sl_");
});

test("the free plan has no API", () => {
  assert.equal(PLANS.free.api, false);
  assert.equal(PLANS.starter.api, true);
  assert.equal(PLANS.msp.api, true);
});

test("scanner IPs come from SCANNER_IPS, then SERVER_IP", () => {
  const saved = { list: process.env.SCANNER_IPS, server: process.env.SERVER_IP };
  process.env.SCANNER_IPS = " 192.0.2.1, 192.0.2.2 ,";
  assert.deepEqual(scannerIps(), ["192.0.2.1", "192.0.2.2"]);
  delete process.env.SCANNER_IPS;
  process.env.SERVER_IP = "192.0.2.9";
  assert.deepEqual(scannerIps(), ["192.0.2.9"]);
  process.env.SCANNER_IPS = saved.list ?? "";
  process.env.SERVER_IP = saved.server ?? "";
  if (saved.list === undefined) delete process.env.SCANNER_IPS;
  if (saved.server === undefined) delete process.env.SERVER_IP;
  assert.match(SCAN_USER_AGENT, /^ScanLantern\/1\.0 /);
});
