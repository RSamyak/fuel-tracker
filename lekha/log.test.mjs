import test from "node:test";
import assert from "node:assert/strict";
import { byTime, decode, encode, isName, parsePath, pathOf, slugify } from "./log.js";

test("a path names its book, device, and month, and only such paths are files", () => {
  const path = pathOf("sample", "phone-3f9a2c", "2026-11-28T08:30:00.000Z");
  assert.equal(path, "sample/log/phone-3f9a2c/2026-11.jsonl");
  assert.deepEqual(parsePath(path), { book: "sample", device: "phone-3f9a2c", month: "2026-11" });
  for (const other of ["README.md", "sample/log/phone/2026-11.json", "Sample/log/phone/2026-11.jsonl", "sample/phone/2026-11.jsonl"]) assert.equal(parsePath(other), null);
});

test("names are lower case words joined by hyphens", () => {
  assert.equal(slugify("  Thailand, 2026! "), "thailand-2026");
  assert.ok(isName("thailand-2026"));
  assert.ok(!isName("-thailand") && !isName("Thai") && !isName(""));
});

test("events go one to a line, and a bad line is counted, not fatal", () => {
  const events = [{ at: "2026-11-28T08:00:00.000Z", device: "a", kind: "item", text: "Tea\nand toast" }];
  assert.deepEqual(decode(encode(events)), { events, bad: 0 });
  const { events: read, bad } = decode(`${encode(events)}not json\n{"at":"x"}\n\n`);
  assert.deepEqual([read, bad], [events, 2]);
});

test("every device folds in the same order: time, then device", () => {
  const e = (at, device) => ({ at, device });
  const sorted = [e("2", "b"), e("1", "z"), e("2", "a")].sort(byTime);
  assert.deepEqual(sorted, [e("1", "z"), e("2", "a"), e("2", "b")]);
});
