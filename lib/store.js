// What this device keeps: each file as the repo last held it, with the file's id; the changes made here
// and not yet sent; and its own settings, such as its name and the link to the repo.
//
// A change is a document written whole, or a row put or removed in an account.  Reads come from memory,
// with the pending changes applied.  Changes are applied one at a time, in order, and written through to
// `kv`: IndexedDB in the browser, a Map in tests.  `kv` is `read() → [key, value][]` and `write(changes)`,
// where a change to `undefined` deletes.
//
// `chunk(row)` names the file a row belongs in, and `sort` orders rows.  Both are the app's.
import { byDate, chunkPath, parsePath } from "./layout.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function createStore(kv, { chunk = () => "all", sort = byDate } = {}) {
  let files, docs, rows, settings;
  let queue = Promise.resolve();
  const serial = (work) => (queue = queue.catch(() => {}).then(work));

  async function load() {
    [files, docs, rows, settings] = [new Map(), new Map(), new Map(), {}];
    for (const [key, value] of await kv.read()) {
      const [kind] = key.split(":", 1);
      const rest = key.slice(kind.length + 1);
      if (kind === "file") files.set(rest, value);
      else if (kind === "doc") docs.set(rest, value);
      else if (kind === "row") rows.set(rest, value);
      else if (kind === "setting") settings[rest] = value;
    }
  }
  await load();

  // Pending row changes are keyed `<path>#<id>`; a value of null is a removal.
  const rowKey = (path, id) => `${path}#${id}`;
  const pendingIn = (path) => new Map([...rows].filter(([key]) => key.startsWith(`${path}#`)).map(([key, row]) => [key.slice(path.length + 1), row]));
  const chunksOf = (account) => [...files.keys(), ...[...rows.keys()].map((key) => key.split("#")[0])].filter((path) => parsePath(path)?.kind === "chunk" && parsePath(path).account === account);

  // The rows a file holds, as the repo has them, with this device's changes applied.
  function merged(path) {
    const held = new Map((files.get(path)?.value ?? []).map((row) => [row.id, row]));
    for (const [id, row] of pendingIn(path)) row === null ? held.delete(id) : held.set(id, row);
    return [...held.values()].sort(sort);
  }

  const whereIs = (account, id) => chunksOf(account).find((path) => merged(path).some((row) => row.id === id)) ?? null;

  return {
    get: (name) => settings[name] ?? null,
    set: (name, value) => serial(() => {
      settings[name] = value;
      return kv.write([[`setting:${name}`, value ?? undefined]]);
    }),

    accounts: () => [...new Set([...files.keys(), ...docs.keys()].map((path) => parsePath(path)?.account).filter(Boolean))].sort(),
    doc: (path) => docs.get(path) ?? files.get(path)?.value ?? null,
    seenDoc: (path) => files.get(path)?.value ?? null,
    rows: (account) => [...new Set(chunksOf(account))].flatMap(merged).sort(sort),

    put: (account, row) => serial(() => {
      const path = chunkPath(account, chunk(row));
      const changes = [[`row:${rowKey(path, row.id)}`, row]];
      rows.set(rowKey(path, row.id), row);
      const before = whereIs(account, row.id);
      if (before && before !== path) {
        rows.set(rowKey(before, row.id), null);
        changes.push([`row:${rowKey(before, row.id)}`, null]);
      }
      return kv.write(changes);
    }),
    remove: (account, id) => serial(() => {
      const path = whereIs(account, id);
      if (!path) return;
      rows.set(rowKey(path, id), null);
      return kv.write([[`row:${rowKey(path, id)}`, null]]);
    }),
    setDoc: (path, value) => serial(() => {
      docs.set(path, value);
      return kv.write([[`doc:${path}`, value]]);
    }),

    unsent: () => docs.size + rows.size,
    pendingPaths: () => [...new Set([...docs.keys(), ...[...rows.keys()].map((key) => key.split("#")[0])])],
    broken: (path) => files.has(path) && files.get(path).value === null,
    seen: () => new Map([...files].map(([path, { id }]) => [path, id])),

    // What to write for a path: the document, or the repo's rows with the pending changes applied.
    outgoing(path) {
      if (docs.has(path)) return { value: docs.get(path), applied: null };
      return { value: merged(path), applied: pendingIn(path) };
    },

    sent: (path, id, value, applied) => serial(() => {
      files.set(path, { id, value });
      const changes = [[`file:${path}`, { id, value }]];
      if (applied === null) {
        if (same(docs.get(path), value)) {
          docs.delete(path);
          changes.push([`doc:${path}`, undefined]);
        }
      } else {
        for (const [rowId, row] of applied) {
          if (!same(rows.get(rowKey(path, rowId)), row)) continue;
          rows.delete(rowKey(path, rowId));
          changes.push([`row:${rowKey(path, rowId)}`, undefined]);
        }
      }
      return kv.write(changes);
    }),

    // Files as the repo now holds them.  A pending change the repo already shows is done with.
    receive: (arrived, gone) => serial(() => {
      const changes = [];
      for (const { path, id, value } of arrived) {
        files.set(path, { id, value });
        changes.push([`file:${path}`, { id, value }]);
        if (value === null) continue;
        if (docs.has(path) && same(docs.get(path), value)) {
          docs.delete(path);
          changes.push([`doc:${path}`, undefined]);
        }
        const held = new Map(Array.isArray(value) ? value.map((row) => [row.id, row]) : []);
        for (const [rowId, row] of pendingIn(path)) {
          if (!(row === null ? !held.has(rowId) : same(held.get(rowId), row))) continue;
          rows.delete(rowKey(path, rowId));
          changes.push([`row:${rowKey(path, rowId)}`, undefined]);
        }
      }
      for (const path of gone) {
        files.delete(path);
        changes.push([`file:${path}`, undefined]);
      }
      return kv.write(changes);
    }),

    // Everything from the repo and everything unsent goes.  The name and the link stay.
    reset: () => serial(() => {
      const changes = [
        ...[...files.keys()].map((path) => [`file:${path}`]),
        ...[...docs.keys()].map((path) => [`doc:${path}`]),
        ...[...rows.keys()].map((key) => [`row:${key}`]),
        ["setting:opened"],
      ];
      files.clear();
      docs.clear();
      rows.clear();
      delete settings.opened;
      return kv.write(changes);
    }),

    // What another tab of this app has written since.
    reload: () => serial(load),
  };
}

// The browser's store for one app.  `name` keeps apps on the same origin apart.
export function idbKv(name) {
  const db = new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("kv");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const done = (tx) => new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
  return {
    async read() {
      const tx = (await db).transaction("kv");
      const keys = tx.objectStore("kv").getAllKeys();
      const values = tx.objectStore("kv").getAll();
      await done(tx);
      return keys.result.map((key, i) => [key, values.result[i]]);
    },
    async write(changes) {
      const tx = (await db).transaction("kv", "readwrite");
      for (const [key, value] of changes) value === undefined ? tx.objectStore("kv").delete(key) : tx.objectStore("kv").put(value, key);
      await done(tx);
    },
  };
}
