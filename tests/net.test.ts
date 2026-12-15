import { test } from "node:test";
import assert from "node:assert/strict";
import { HostError, isPublicIp, normalizeHost } from "../src/lib/net";
import { gradeFor } from "../src/lib/grade";

test("normalizeHost cleans up what people paste", () => {
  assert.equal(normalizeHost("https://WWW.Example.com/path?q=1"), "www.example.com");
  assert.equal(normalizeHost("example.com."), "example.com");
});

test("normalizeHost refuses IPs and private names", () => {
  assert.throws(() => normalizeHost("169.254.169.254"), HostError);
  assert.throws(() => normalizeHost("localhost"), HostError);
  assert.throws(() => normalizeHost("printer.local"), HostError);
});

test("isPublicIp blocks private, metadata and mapped addresses", () => {
  assert.equal(isPublicIp("8.8.8.8"), true);
  assert.equal(isPublicIp("10.0.0.5"), false);
  assert.equal(isPublicIp("169.254.169.254"), false);
  assert.equal(isPublicIp("::ffff:127.0.0.1"), false);
  assert.equal(isPublicIp("149.56.19.140"), false);
});

test("grade follows the worst open problem", () => {
  assert.equal(gradeFor([]), "A");
  assert.equal(gradeFor(["low", "info"]), "B");
  assert.equal(gradeFor(["medium", "critical"]), "F");
});
