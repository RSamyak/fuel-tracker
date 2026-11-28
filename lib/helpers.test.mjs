import test from "node:test";
import assert from "node:assert/strict";
import { day, isDate } from "./dates.js";
import { readLink, writeLink } from "./link.js";
import { decimal, decimals, money, units } from "./money.js";

test("amounts are exact, and INR groups the Indian way", () => {
  assert.equal(decimals("INR"), 2);
  assert.equal(decimals("JPY"), 0);
  assert.equal(units("1234.5", 2), 123450n);
  assert.equal(units("-0.07", 2), -7n);
  assert.throws(() => units("1.234", 2), RangeError);
  assert.equal(decimal(-7n, 2), "-0.07");
  assert.equal(money(1234567891n, "INR"), "₹1,23,45,678.91");
  assert.equal(money(1234567891n, "USD"), "$12,345,678.91");
});

test("dates read as Indian English", () => {
  assert.match(day("2026-11-28"), /^Sat, 28 Nov,? 2026$/);
  assert.ok(isDate("2028-02-29") && !isDate("2026-02-29") && !isDate("28-11-2026"));
});

test("a share link round trips, and needs both repo and token", () => {
  const link = { repo: "o/r", token: "github_pat_x", name: "Asha", account: "sample" };
  assert.deepEqual(readLink(writeLink("https://x.test/app/", link)), link);
  assert.equal(readLink("https://x.test/app/#repo=o%2Fr"), null);
  assert.equal(readLink("#list"), null);
});
