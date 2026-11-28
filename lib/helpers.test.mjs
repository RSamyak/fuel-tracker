import test from "node:test";
import assert from "node:assert/strict";
import { about, fold } from "./book.js";
import { day, isDate } from "./dates.js";
import { standing, track } from "./entries.js";
import { readLink, writeLink } from "./link.js";
import { decimal, decimals, money, units } from "./money.js";

const e = (kind, rest = {}) => ({ at: "", device: "d", kind, ...rest });

test("the template's kinds name and lock a book; the rest go to the app", () => {
  const seen = [];
  const events = [e("lekha.name", { name: "Thailand" }), e("item"), e("lekha.lock", { locked: true })];
  const { state, info } = fold(events, { initial: () => 0, reduce: (n, event) => (seen.push(event.kind), n + 1) }, "slug");
  assert.deepEqual([state, info, seen], [1, { name: "Thailand", locked: true }, ["item"]]);
  assert.deepEqual(about([], "slug"), { name: "slug", locked: false });
});

test("the latest version of an entry stands; a void withdraws it; history stays", () => {
  const entries = new Map();
  for (const event of [e("item", { entry: "x", text: "a", at: "1" }), e("item", { entry: "y", text: "b" }), e("item", { entry: "x", text: "c" }), e("item", { entry: "y", void: true })]) track(entries, event);
  assert.deepEqual(standing(entries).map(({ text, created, versions }) => [text, created, versions.length]), [["c", "1", 2]]);
});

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
  const link = { repo: "o/r", token: "github_pat_x", name: "Asha", book: "sample" };
  assert.deepEqual(readLink(writeLink("https://x.test/app/", link)), link);
  assert.equal(readLink("https://x.test/app/#repo=o%2Fr"), null);
  assert.equal(readLink("#list"), null);
});
