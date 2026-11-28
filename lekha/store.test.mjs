import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "./store.js";
import { memoryKv } from "./testing.js";

test("an appended event is stamped by the store, in rising order, and waits to be sent", async () => {
  const store = await createStore(memoryKv());
  await store.set("name", "Asha's phone");
  const events = await store.append("sample", [{ kind: "item", text: "a" }, { kind: "item", text: "b", at: "1901-01-01", device: "forged" }]);
  assert.match(store.get("device"), /^asha-s-phone-[0-9a-f]{6}$/);
  assert.ok(events.every((event) => event.device === store.get("device")));
  assert.ok(events[0].at < events[1].at);
  assert.deepEqual(store.unsent("sample"), events);
  assert.deepEqual(store.books(), ["sample"]);
  assert.deepEqual([...store.pending().values()], [events]);
});

test("what a store keeps survives a reload", async () => {
  const kv = memoryKv();
  const first = await createStore(kv);
  await first.set("link", { repo: "o/r", token: "t" });
  const [event] = await first.append("sample", [{ kind: "item" }]);
  const second = await createStore(kv);
  assert.deepEqual(second.get("link"), { repo: "o/r", token: "t" });
  assert.deepEqual(second.events("sample"), [event]);
  const [later] = await second.append("sample", [{ kind: "item" }]);
  assert.ok(later.at > event.at);
});

test("a sent event moves into its file; one heard back about is sent too", async () => {
  const store = await createStore(memoryKv());
  const [a, b] = await store.append("sample", [{ kind: "item" }, { kind: "item" }]);
  const [path] = store.pending().keys();
  await store.sent(path, "v1", [a]);
  assert.deepEqual(store.unsent(), [b]);
  assert.deepEqual(store.fileEvents(path), [a]);
  await store.receive([{ path, id: "v2", events: [a, b] }], []);
  assert.deepEqual(store.unsent(), []);
  assert.deepEqual(store.events("sample"), [a, b]);
});

test("reset forgets the repo's copy, and keeps the device and the link", async () => {
  const store = await createStore(memoryKv());
  await store.set("link", { repo: "o/r", token: "t" });
  await store.append("sample", [{ kind: "item" }]);
  await store.receive([{ path: "other/log/x-1/2026-11.jsonl", id: "v1", events: [] }], []);
  const device = store.get("device");
  await store.reset();
  assert.deepEqual([store.books(), store.seen().size], [[], 0]);
  assert.deepEqual([store.get("device"), store.get("link")], [device, { repo: "o/r", token: "t" }]);
});
