import test from "node:test";
import assert from "node:assert/strict";
import { createFolder } from "./remote-folder.js";
import { createGitHub } from "./remote-github.js";
import { createStore } from "./store.js";
import { sync } from "./sync.js";
import { memoryKv } from "./testing.js";

test("GitHub: lists blobs, reads text, writes against a sha, as the device", async () => {
  const calls = [];
  const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  const request = async (url, init = {}) => {
    calls.push([init.method ?? "GET", url.replace("https://api.github.com/repos/o/r", ""), init.body && JSON.parse(init.body)]);
    if (url.endsWith("/o/r")) return reply({ default_branch: "main" });
    if (url.includes("/git/trees/")) return reply({ tree: [{ path: "a/log/d/2026-11.jsonl", type: "blob", sha: "s1" }, { path: "a", type: "tree", sha: "t" }] });
    if (url.includes("/git/blobs/")) return reply({ content: Buffer.from("café\n").toString("base64") });
    return reply({ content: { sha: "s2" } });
  };
  const remote = createGitHub({ repo: "o/r", token: "t", author: { name: "Phone", email: "phone@lekha.invalid" } }, request);
  assert.deepEqual([...(await remote.files())], [["a/log/d/2026-11.jsonl", "s1"]]);
  assert.equal(await remote.read("s1"), "café\n");
  assert.equal(await remote.write("a/log/d/2026-11.jsonl", "café\n", "a: 1 change", "s1"), "s2");
  const [, path, body] = calls.at(-1);
  assert.equal(path, "/contents/a/log/d/2026-11.jsonl");
  assert.deepEqual([body.sha, body.branch, body.committer.name, Buffer.from(body.content, "base64").toString()], ["s1", "main", "Phone", "café\n"]);
});

test("GitHub: a refused token is a 401", async () => {
  const remote = createGitHub({ repo: "o/r", token: "bad" }, async () => ({ ok: false, status: 401, json: async () => ({ message: "Bad credentials" }) }));
  await assert.rejects(remote.files(), { status: 401, message: "Bad credentials" });
});

// A directory in memory, shaped like the browser's FileSystemDirectoryHandle.
function directory(name = "root") {
  const children = new Map();
  let clock = 1;
  const file = (fileName) => {
    let [text, modified] = ["", 0];
    return {
      kind: "file",
      name: fileName,
      getFile: async () => ({ size: text.length, lastModified: modified, text: async () => text }),
      createWritable: async () => ({ write: async (next) => (text = next), close: async () => (modified = clock++) }),
    };
  };
  return {
    kind: "directory",
    name,
    children,
    queryPermission: async () => "granted",
    async *entries() {
      yield* children;
    },
    async getDirectoryHandle(part, { create } = {}) {
      if (!children.has(part) && create) children.set(part, directory(part));
      return children.get(part);
    },
    async getFileHandle(part, { create } = {}) {
      if (!children.has(part) && create) children.set(part, file(part));
      return children.get(part);
    },
  };
}

test("Folder: two devices sync through one folder", async () => {
  const root = directory();
  const [phone, laptop] = [await createStore(memoryKv()), await createStore(memoryKv())];
  await phone.append("sample", [{ kind: "item", text: "tea" }]);
  await sync(phone, createFolder(root));
  await sync(laptop, createFolder(root));
  assert.deepEqual(laptop.events("sample").map((event) => event.text), ["tea"]);
  assert.deepEqual([...root.children.keys()], ["sample"]);
});

test("Folder: a single book is refused", async () => {
  const root = directory("sample");
  const phone = await createStore(memoryKv());
  await phone.append("sample", [{ kind: "item" }]);
  await sync(phone, createFolder(root));
  await assert.rejects(createFolder(root.children.get("sample")).files(), { status: 400 });
});
