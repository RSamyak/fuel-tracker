// What this device keeps: the events it has from the repo, file by file with each file's id; the events
// it has not sent; and its own settings, such as its name, its device id, and the link to the repo.
//
// Reads come from memory.  Changes are applied one at a time, in order, and written through to `kv`:
// IndexedDB in the browser, a Map in tests.  `kv` is `read() → [key, value][]` and `write(changes)`,
// where a change to `undefined` deletes.
import { byTime, parsePath, pathOf, slugify } from "./log.js";

export async function createStore(kv) {
  let files, unsent, settings, clock;
  let queue = Promise.resolve();
  const serial = (work) => (queue = queue.catch(() => {}).then(work));

  async function load() {
    [files, unsent, settings] = [new Map(), new Map(), {}];
    for (const [key, value] of await kv.read()) {
      const [kind] = key.split(":", 1);
      const rest = key.slice(kind.length + 1);
      if (kind === "file") files.set(rest, value);
      else if (kind === "unsent") unsent.set(rest, value);
      else if (kind === "setting") settings[rest] = value;
    }
    const mine = [...[...files.values()].flatMap((file) => file.events), ...[...unsent.values()].map(({ event }) => event)];
    clock = mine.filter((event) => event.device === settings.device).reduce((latest, { at }) => (at > latest ? at : latest), "");
  }
  await load();

  // This device's times only ever rise, so its events keep the order they were made in.
  function tick() {
    const now = new Date().toISOString();
    return (clock = now > clock ? now : new Date(Date.parse(clock) + 1).toISOString());
  }

  const received = (book) => [...files].filter(([path]) => parsePath(path)?.book === book).flatMap(([, file]) => file.events);
  const waiting = (book) => [...unsent.values()].filter((u) => book === undefined || u.book === book).map(({ event }) => event);
  const forget = (book, events) => events.flatMap(({ at }) => (unsent.delete(`${book}/${at}`) ? [[`unsent:${book}/${at}`, undefined]] : []));

  return {
    get: (name) => settings[name] ?? null,
    set: (name, value) => serial(() => {
      settings[name] = value;
      return kv.write([[`setting:${name}`, value ?? undefined]]);
    }),

    books: () => [...new Set([...[...files.keys()].map((path) => parsePath(path)?.book), ...[...unsent.values()].map((u) => u.book)])].filter(Boolean).sort(),
    events: (book) => [...received(book), ...waiting(book)].sort(byTime),
    received: (book) => received(book).sort(byTime),
    unsent: waiting,
    seen: () => new Map([...files].map(([path, { id }]) => [path, id])),
    fileEvents: (path) => files.get(path)?.events ?? [],
    // Unsent events by the file each belongs in.
    pending() {
      const byPath = new Map();
      for (const { book, event } of unsent.values()) {
        const path = pathOf(book, event.device, event.at);
        byPath.set(path, [...(byPath.get(path) ?? []), event]);
      }
      return byPath;
    },

    // An event's time and device are the store's to set, whatever the payload says.
    append: (book, payloads) => serial(async () => {
      const changes = [];
      if (!settings.device) {
        settings.device = `${slugify(settings.name ?? "") || "device"}-${crypto.randomUUID().slice(0, 6)}`;
        changes.push(["setting:device", settings.device]);
      }
      const events = payloads.map(({ at, device, ...payload }) => ({ at: tick(), device: settings.device, ...payload }));
      for (const event of events) {
        unsent.set(`${book}/${event.at}`, { book, event });
        changes.push([`unsent:${book}/${event.at}`, { book, event }]);
      }
      await kv.write(changes);
      return events;
    }),

    // Files as the repo now holds them.  An event this device sent, but never heard back about, is sent.
    receive: (arrived, gone) => serial(() => {
      const changes = [];
      for (const { path, id, events } of arrived) {
        files.set(path, { id, events });
        changes.push([`file:${path}`, { id, events }]);
        const { book, device } = parsePath(path);
        if (device === settings.device) changes.push(...forget(book, events));
      }
      for (const path of gone) {
        files.delete(path);
        changes.push([`file:${path}`, undefined]);
      }
      return kv.write(changes);
    }),

    sent: (path, id, events) => serial(() => {
      const file = { id, events: [...(files.get(path)?.events ?? []), ...events].sort(byTime) };
      files.set(path, file);
      return kv.write([[`file:${path}`, file], ...forget(parsePath(path).book, events)]);
    }),

    // Everything from the repo goes, to be fetched again.  The device, its name, and the link stay.
    reset: () => serial(() => {
      const changes = [...[...files.keys()].map((path) => [`file:${path}`]), ...[...unsent.keys()].map((key) => [`unsent:${key}`]), ["setting:opened"]];
      files.clear();
      unsent.clear();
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
