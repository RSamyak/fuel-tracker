import test from "node:test";
import assert from "node:assert/strict";
import { decode } from "./log.js";
import { createStore } from "./store.js";
import { sync } from "./sync.js";
import { memoryKv, memoryRepo } from "./testing.js";

const device = async (name) => {
  const store = await createStore(memoryKv());
  await store.set("name", name);
  return store;
};

test("one device's events reach another, each in its own file", async () => {
  const repo = memoryRepo();
  const [phone, laptop] = [await device("phone"), await device("laptop")];
  await phone.append("sample", [{ kind: "item", text: "tea" }]);
  await laptop.append("sample", [{ kind: "item", text: "toast" }]);

  assert.deepEqual(await sync(phone, repo), { pulled: 0, pushed: 1, notices: [] });
  assert.deepEqual(await sync(laptop, repo), { pulled: 1, pushed: 1, notices: [] });
  assert.deepEqual(await sync(phone, repo), { pulled: 1, pushed: 0, notices: [] });

  const texts = (store) => store.events("sample").map((event) => event.text);
  assert.deepEqual(texts(phone), texts(laptop));
  assert.equal(repo.paths().length, 2);
  assert.ok(repo.paths().every((path) => path.startsWith("sample/log/")));
});

test("a thousand events in a month are one file and one write", async () => {
  const repo = memoryRepo();
  const phone = await device("phone");
  await phone.append("sample", Array.from({ length: 1000 }, (_, i) => ({ kind: "item", text: String(i) })));
  assert.equal((await sync(phone, repo)).pushed, 1000);
  assert.equal(repo.writes, 1);
  assert.equal(decode(repo.text(repo.paths()[0])).events.length, 1000);
});

test("a later sync appends to the device's file, keeping what it held", async () => {
  const repo = memoryRepo();
  const phone = await device("phone");
  await phone.append("sample", [{ kind: "item", text: "a" }]);
  await sync(phone, repo);
  await phone.append("sample", [{ kind: "item", text: "b" }]);
  await sync(phone, repo);
  assert.deepEqual(decode(repo.text(repo.paths()[0])).events.map((event) => event.text), ["a", "b"]);
});

test("when another tab wrote first, the device reads again and retries", async () => {
  const repo = memoryRepo();
  const kv = memoryKv();
  const [tab1, tab2] = [await createStore(kv), await createStore(kv)];
  await tab1.append("sample", [{ kind: "item", text: "one" }]);
  await tab2.reload();
  await tab2.append("sample", [{ kind: "item", text: "two" }]);
  await sync(tab1, repo);
  // tab2 has not seen tab1's write, so its first write is refused.
  const listing = repo.files;
  let stale = true;
  repo.files = async () => (stale ? ((stale = false), new Map()) : listing());
  await sync(tab2, repo);
  assert.deepEqual(decode(repo.text(repo.paths()[0])).events.map((event) => event.text), ["one", "two"]);
});

test("a file removed from the repo is dropped here; a bad line is reported", async () => {
  const repo = memoryRepo();
  const phone = await device("phone");
  repo.edit("sample/log/seed-0000/2026-11.jsonl", '{"at":"2026-11-01T00:00:00.000Z","device":"seed-0000","kind":"item"}\nbroken\n');
  const { notices } = await sync(phone, repo);
  assert.equal(notices.length, 1);
  assert.equal(phone.events("sample").length, 1);
  repo.remove("sample/log/seed-0000/2026-11.jsonl");
  await sync(phone, repo);
  assert.deepEqual(phone.books(), []);
});

test("a book locked in the repo receives, and sends only what unlocks it", async () => {
  const repo = memoryRepo();
  const [phone, laptop] = [await device("phone"), await device("laptop")];
  await laptop.append("sample", [{ kind: "lekha.lock", locked: true }]);
  await sync(laptop, repo);
  await phone.append("sample", [{ kind: "item", text: "late" }]);
  const locked = (book) => phone.received(book).filter((event) => event.kind === "lekha.lock").at(-1)?.locked ?? false;
  assert.equal((await sync(phone, repo, { locked })).pushed, 0);
  await phone.append("sample", [{ kind: "lekha.lock", locked: false }]);
  assert.equal((await sync(phone, repo, { locked })).pushed, 1);
  assert.equal((await sync(phone, repo, { locked })).pushed, 1);
});
