import test from "node:test";
import assert from "node:assert/strict";
import { decode } from "./layout.js";
import { createStore } from "./store.js";
import { sync } from "./sync.js";
import { memoryKv, memoryRepo } from "./testing.js";

const row = (id, date, rest = {}) => ({ id, date, ...rest });
const texts = (store) => store.rows("sample").map((r) => r.text);

test("one device's rows reach another, and the files are the account's settings and its chunk", async () => {
  const repo = memoryRepo();
  const [phone, laptop] = [await createStore(memoryKv()), await createStore(memoryKv())];
  await phone.setDoc("sample/account.json", { name: "Sample" });
  await phone.put("sample", row("a", "2026-01-01", { text: "tea" }));
  await laptop.put("sample", row("b", "2026-01-02", { text: "toast" }));

  assert.deepEqual(await sync(phone, repo), { pulled: 0, pushed: 2, notices: [] });
  assert.deepEqual(await sync(laptop, repo), { pulled: 2, pushed: 1, notices: [] });
  assert.deepEqual(await sync(phone, repo), { pulled: 1, pushed: 0, notices: [] });

  assert.deepEqual(texts(phone), ["tea", "toast"]);
  assert.deepEqual(texts(phone), texts(laptop));
  assert.deepEqual(repo.paths(), ["sample/account.json", "sample/all.json"]);
  assert.deepEqual(laptop.doc("sample/account.json"), { name: "Sample" });
});

test("a thousand rows are one file and one write", async () => {
  const repo = memoryRepo();
  const phone = await createStore(memoryKv());
  for (let i = 0; i < 1000; i += 1) await phone.put("sample", row(String(i).padStart(4, "0"), "2026-01-01"));
  assert.equal((await sync(phone, repo)).pushed, 1000);
  assert.equal(repo.writes, 1);
  assert.equal(decode(repo.text("sample/all.json"), "chunk").length, 1000);
});

test("when two devices change the same file, both changes survive", async () => {
  const repo = memoryRepo();
  const [phone, laptop] = [await createStore(memoryKv()), await createStore(memoryKv())];
  await phone.put("sample", row("a", "2026-01-01", { text: "a" }));
  await sync(phone, repo);
  await sync(laptop, repo);
  await phone.put("sample", row("b", "2026-01-02", { text: "b" }));
  await laptop.put("sample", row("a", "2026-01-01", { text: "a, edited" }));
  await laptop.put("sample", row("c", "2026-01-03", { text: "c" }));
  await sync(phone, repo);
  // The laptop's copy of the file is stale, so its first write is refused, and it merges and retries.
  await sync(laptop, repo);
  await sync(phone, repo);
  assert.deepEqual(texts(laptop), ["a, edited", "b", "c"]);
  assert.deepEqual(texts(phone), texts(laptop));
});

test("a file that will not parse is reported and never overwritten; a removed file is dropped here", async () => {
  const repo = memoryRepo();
  const phone = await createStore(memoryKv());
  repo.edit("sample/all.json", "[{broken");
  const { notices } = await sync(phone, repo);
  assert.equal(notices.length, 1);
  await phone.put("sample", row("a", "2026-01-01"));
  assert.equal((await sync(phone, repo)).pushed, 0);
  assert.equal(repo.text("sample/all.json"), "[{broken");
  repo.remove("sample/all.json");
  assert.equal((await sync(phone, repo)).pushed, 1);
  assert.deepEqual(decode(repo.text("sample/all.json"), "chunk"), [row("a", "2026-01-01")]);
});

test("an account locked in the repo receives, and sends only what unlocks it", async () => {
  const repo = memoryRepo();
  const [phone, laptop] = [await createStore(memoryKv()), await createStore(memoryKv())];
  await laptop.setDoc("sample/account.json", { name: "Sample", locked: true });
  await sync(laptop, repo);
  await phone.put("sample", row("a", "2026-01-01", { text: "late" }));
  const locked = (account) => phone.seenDoc(`${account}/account.json`)?.locked ?? false;
  assert.equal((await sync(phone, repo, { locked })).pushed, 0);
  // The unlock goes first; once the repo shows it, the waiting row follows in the same pass.
  await phone.setDoc("sample/account.json", { name: "Sample", locked: false });
  assert.equal((await sync(phone, repo, { locked })).pushed, 2);
  assert.deepEqual(decode(repo.text("sample/all.json"), "chunk").map((r) => r.text), ["late"]);
});
