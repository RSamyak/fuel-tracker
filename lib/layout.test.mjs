import test from "node:test";
import assert from "node:assert/strict";
import { accountPath, byDate, chunkPath, decode, encode, isName, newId, parsePath, slugify } from "./layout.js";

test("a path is the book's settings, an account's settings, or a chunk of its rows", () => {
  assert.deepEqual(parsePath("book.json"), { kind: "book" });
  assert.deepEqual(parsePath(accountPath("swift")), { kind: "account", account: "swift" });
  assert.deepEqual(parsePath(chunkPath("swift", "2026")), { kind: "chunk", account: "swift", chunk: "2026" });
  for (const other of ["README.md", "Swift/all.json", "swift/log/x.json", "swift/all.jsonl", "swift.json"]) assert.equal(parsePath(other), null);
});

test("names are lower case words joined by hyphens", () => {
  assert.equal(slugify("  Thailand, 2026! "), "thailand-2026");
  assert.ok(isName("thailand-2026"));
  assert.ok(!isName("-thailand") && !isName("Thai") && !isName(""));
});

test("a chunk is rows with an id and a date; anything else is left alone", () => {
  const rows = [{ id: "a", date: "2026-01-02", text: "Tea\nand toast" }];
  assert.deepEqual(decode(encode(rows), "chunk"), rows);
  assert.equal(decode("not json", "chunk"), null);
  assert.equal(decode('[{"id":"a"}]', "chunk"), null);
  assert.equal(decode("[]", "account"), null);
  assert.deepEqual(decode('{"name":"Swift"}', "account"), { name: "Swift" });
});

test("rows sort by date, then id; ids made later sort later", () => {
  const r = (date, id) => ({ date, id });
  assert.deepEqual([r("2", "b"), r("1", "z"), r("2", "a")].sort(byDate), [r("1", "z"), r("2", "a"), r("2", "b")]);
  assert.ok(newId(1_000_000) < newId(1_000_001));
  assert.notEqual(newId(), newId());
});
