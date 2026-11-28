// Makes this device a copy of the repo, plus the events it has not sent.
//
// The repo is the truth.  A file whose id is new here is read again; a file gone from the repo is dropped
// here.  This device writes only its own files, each against the id it last saw, so it cannot overwrite
// another device.  If the id has moved, another tab of this device wrote first: read again and retry.
//
// `remote` is `files() → Map<path, id>`, `read(id) → text`, and `write(path, text, message, id) → id`.
// `locked(book)` is whether the repo's copy of a book is locked.  A locked book still receives, and sends
// only what unlocks it.
import { byTime, decode, encode, parsePath } from "./log.js";

const CONFLICT = new Set([409, 422]);
const TRIES = 3;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function parallel(items, work, width = 8) {
  const results = [];
  for (let i = 0; i < items.length; i += width) results.push(...(await Promise.all(items.slice(i, i + width).map(work))));
  return results;
}

async function pull(store, remote, files, notices) {
  const seen = store.seen();
  const changed = [...files].filter(([path, id]) => parsePath(path) && seen.get(path) !== id);
  const gone = [...seen.keys()].filter((path) => !files.has(path));
  const arrived = await parallel(changed, async ([path, id]) => {
    const { events, bad } = decode(await remote.read(id));
    if (bad) notices.push(`${path}: ${plural(bad, "line")} could not be read, and ${bad === 1 ? "was" : "were"} skipped`);
    return { path, id, events };
  });
  if (arrived.length || gone.length) await store.receive(arrived, gone);
  return arrived.length + gone.length;
}

async function push(store, remote, files, locked) {
  let pushed = 0;
  for (const [path, events] of store.pending()) {
    const { book } = parsePath(path);
    const sending = locked(book) ? events.filter((event) => event.kind === "lekha.lock") : events;
    if (!sending.length) continue;
    const text = encode([...store.fileEvents(path), ...sending].sort(byTime));
    const id = await remote.write(path, text, `${book}: ${plural(sending.length, "change")}`, files.get(path));
    await store.sent(path, id, sending);
    pushed += sending.length;
  }
  return pushed;
}

export async function sync(store, remote, { locked = () => false } = {}) {
  const notices = [];
  let pulled = 0;
  for (let attempt = 1; ; attempt += 1) {
    const files = await remote.files();
    pulled += await pull(store, remote, files, notices);
    try {
      const pushed = await push(store, remote, files, locked);
      return { pulled, pushed, notices };
    } catch (error) {
      if (!CONFLICT.has(error.status) || attempt === TRIES) throw error;
    }
  }
}
