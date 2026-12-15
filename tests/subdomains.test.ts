import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_SUBDOMAINS, cleanNames, keepBest, pickForLookup } from "../src/lib/subdomains";

const TOO_MANY = MAX_SUBDOMAINS + 1;

test("cleanNames keeps real subdomains once, with sources merged", () => {
  const names = cleanNames(
    [
      { host: "App.Example.com.", sources: ["crtsh"] },
      { host: "app.example.com", sources: ["hackertarget"] },
      { host: "*.dev.example.com", sources: ["crtsh"] },
      { host: "api.example.com", sources: [] },
    ],
    "example.com",
  );
  assert.deepEqual(names, [
    { host: "api.example.com", sources: [] },
    { host: "app.example.com", sources: ["crtsh", "hackertarget"] },
    { host: "dev.example.com", sources: ["crtsh"] },
  ]);
});

test("cleanNames drops the main domain, other domains and junk", () => {
  const junk = ["example.com", "*.example.com", "evil.com", "notexample.com", "a.example.com.evil.com", "bad_name.example.com", "-x.example.com", "a b.example.com", ""];
  assert.deepEqual(cleanNames(junk.map((host) => ({ host, sources: ["x"] })), "example.com"), []);
});

test("keepBest puts names with their own address ahead of wildcard and dead ones", () => {
  const found = [
    { host: "dead.example.com", sources: [], addresses: [], cname: null },
    { host: "wild.example.com", sources: [], addresses: ["1.1.1.1"], cname: null },
    { host: "real.example.com", sources: [], addresses: ["8.8.8.8"], cname: null },
  ];
  assert.deepEqual(keepBest(found, ["1.1.1.1"]).map((item) => item.host), ["dead.example.com", "real.example.com", "wild.example.com"]);
  assert.equal(keepBest(Array.from({ length: TOO_MANY }, (_, i) => ({ host: `n${i}.example.com`, sources: [], addresses: [], cname: null })), []).length, MAX_SUBDOMAINS);
});

test("pickForLookup checks names from more sources first", () => {
  const picked = pickForLookup([
    { host: "a.b.c.example.com", sources: ["x", "y"] },
    { host: "www.example.com", sources: ["x", "y"] },
    { host: "zzz.example.com", sources: ["x"] },
  ]);
  assert.deepEqual(picked.map((item) => item.host), ["www.example.com", "a.b.c.example.com", "zzz.example.com"]);
});
