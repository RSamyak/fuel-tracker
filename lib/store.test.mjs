import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "./store.js";
import { memoryKv } from "./testing.js";

const row = (id, date, rest = {}) => ({ id, date, ...rest });

test("rows put here are read back sorted, and wait to be sent", async () => {
  const store = await createStore(memoryKv());
  await store.put("sample", row("b", "2026-01-02", { text: "later" }));
  await store.put("sample", row("a", "2026-01-01", { text: "first" }));
  assert.deepEqual(store.rows("sample").map((r) => r.text), ["first", "later"]);
  assert.deepEqual(store.accounts(), []);
  assert.equal(store.unsent(), 2);
  assert.deepEqual(store.pendingPaths(), ["sample/all.json"]);
});

test("what a store keeps survives a reload", async () => {
  const kv = memoryKv();
  const first = await createStore(kv);
  await first.set("link", { repo: "o/r", token: "t" });
  await first.put("sample", row("a", "2026-01-01"));
  await first.setDoc("sample/account.json", { name: "Sample" });
  const second = await createStore(kv);
  assert.deepEqual(second.get("link"), { repo: "o/r", token: "t" });
  assert.deepEqual(second.rows("sample"), [row("a", "2026-01-01")]);
  assert.deepEqual(second.accounts(), ["sample"]);
  assert.deepEqual(second.doc("sample/account.json"), { name: "Sample" });
});

test("a change applies over the repo's copy, and is done with once the repo shows it", async () => {
  const store = await createStore(memoryKv());
  await store.receive([{ path: "sample/all.json", id: "v1", value: [row("a", "2026-01-01", { text: "old" }), row("b", "2026-01-02")] }], []);
  await store.put("sample", row("a", "2026-01-01", { text: "new" }));
  await store.remove("sample", "b");
  assert.deepEqual(store.rows("sample"), [row("a", "2026-01-01", { text: "new" })]);
  const { value, applied } = store.outgoing("sample/all.json");
  assert.deepEqual(value, [row("a", "2026-01-01", { text: "new" })]);
  assert.deepEqual([...applied], [["a", row("a", "2026-01-01", { text: "new" })], ["b", null]]);
  await store.sent("sample/all.json", "v2", value, applied);
  assert.equal(store.unsent(), 0);
  assert.deepEqual(store.seen().get("sample/all.json"), "v2");
});

test("a row whose chunk changes leaves the old file", async () => {
  const store = await createStore(memoryKv(), { chunk: (r) => r.date.slice(0, 4) });
  await store.receive([{ path: "sample/2025.json", id: "v1", value: [row("a", "2025-12-31")] }], []);
  await store.put("sample", row("a", "2026-01-01"));
  assert.deepEqual(store.pendingPaths().sort(), ["sample/2025.json", "sample/2026.json"]);
  assert.deepEqual(store.outgoing("sample/2025.json").value, []);
  assert.deepEqual(store.rows("sample"), [row("a", "2026-01-01")]);
});

test("reset forgets the repo's copy and the unsent, and keeps the name and the link", async () => {
  const store = await createStore(memoryKv());
  await store.set("link", { repo: "o/r", token: "t" });
  await store.set("name", "Phone");
  await store.put("sample", row("a", "2026-01-01"));
  await store.receive([{ path: "other/account.json", id: "v1", value: { name: "Other" } }], []);
  await store.reset();
  assert.deepEqual([store.accounts(), store.seen().size, store.unsent()], [[], 0, 0]);
  assert.deepEqual([store.get("name"), store.get("link")], ["Phone", { repo: "o/r", token: "t" }]);
});
