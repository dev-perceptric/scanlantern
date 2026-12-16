import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNext } from "../src/lib/auth";
import { PLANS } from "../src/lib/plans";
import { INVITE_ROLES, isInviteRole } from "../src/lib/teams";

test("safeNext only allows our app and invite pages", () => {
  assert.equal(safeNext("/invite/abc"), "/invite/abc");
  assert.equal(safeNext("/app/findings"), "/app/findings");
  assert.equal(safeNext("https://evil.example.com"), "/app");
  assert.equal(safeNext("//evil.example.com"), "/app");
  assert.equal(safeNext("/app//evil.example.com"), "/app");
  assert.equal(safeNext("/app\\evil"), "/app");
  assert.equal(safeNext("/login"), "/app");
  assert.equal(safeNext(null), "/app");
});

test("invites can't hand out the owner role", () => {
  assert.ok(!(INVITE_ROLES as readonly string[]).includes("owner")); // widened to ask the question
  assert.equal(isInviteRole("owner"), false);
  assert.equal(isInviteRole("viewer"), true);
});

test("only the MSP plan has client workspaces, and seats grow with the plan", () => {
  assert.equal(PLANS.free.clients, 0);
  assert.equal(PLANS.pro.clients, 0);
  assert.ok(PLANS.msp.clients > 0);
  assert.ok(PLANS.free.seats < PLANS.starter.seats && PLANS.starter.seats < PLANS.pro.seats && PLANS.pro.seats < PLANS.msp.seats);
});
