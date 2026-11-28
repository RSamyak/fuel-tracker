import test from "node:test";
import assert from "node:assert/strict";
import { fold } from "./lekha/book.js";
import { createStore } from "./lekha/store.js";
import { sync } from "./lekha/sync.js";
import { memoryKv, memoryRepo } from "./lekha/testing.js";
import { done, initial, pending, reduce, snapshot } from "./list.js";

const item = (entry, text, rest = {}) => ({ kind: "item", entry, text, done: false, ...rest });

test("items are added, edited, struck, and removed, and two devices agree", async () => {
  const repo = memoryRepo();
  const [phone, laptop] = [await createStore(memoryKv()), await createStore(memoryKv())];
  await phone.append("sample", [item("milk", "Milk"), item("bread", "Bread")]);
  await sync(phone, repo);
  await sync(laptop, repo);
  await laptop.append("sample", [item("milk", "Milk, two litres"), item("bread", "Bread", { done: true })]);
  await sync(laptop, repo);
  await phone.append("sample", [item("tea", "Tea"), item("tea", "Tea", { void: true })]);
  await sync(phone, repo);
  await sync(laptop, repo);

  for (const store of [phone, laptop]) {
    const { state } = fold(store.events("sample"), { reduce, initial }, "sample");
    assert.deepEqual(pending(state).map((i) => i.text), ["Milk, two litres"]);
    assert.deepEqual(done(state).map((i) => i.text), ["Bread"]);
    assert.deepEqual(snapshot(state).columns, ["entry", "text", "done", "created"]);
    assert.deepEqual(snapshot(state).rows.map(({ entry, text, done: struck }) => ({ entry, text, done: struck })), [
      { entry: "milk", text: "Milk, two litres", done: false },
      { entry: "bread", text: "Bread", done: true },
    ]);
  }
});
