// Makes this device a copy of the repo, plus the changes it has not sent.
//
// The repo is the truth.  A file whose id is new here is read again; a file gone from the repo is dropped
// here.  A file is sent as the repo's rows with this device's changes applied, against the id last seen.
// If the id has moved, another device wrote first: read again, apply the same changes to what it wrote,
// and retry.  Both devices' changes survive unless they touched the same row.
//
// `remote` is `files() → Map<path, id>`, `read(id) → text`, and `write(path, text, message, id) → id`.
// `locked(account)` is whether the repo's copy of an account is locked.  A locked account still receives,
// and sends only what unlocks it.
import { decode, encode, parsePath } from "./layout.js";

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
    const value = decode(await remote.read(id), parsePath(path).kind);
    if (value === null) notices.push(`${path} could not be read, and was left as it is`);
    return { path, id, value };
  });
  if (arrived.length || gone.length) await store.receive(arrived, gone);
  return arrived.length + gone.length;
}

const unlocks = (place, value) => place.kind === "account" && value.locked === false;

async function push(store, remote, files, locked) {
  let pushed = 0;
  for (const path of store.pendingPaths()) {
    const place = parsePath(path);
    const { value, applied } = store.outgoing(path);
    if (store.broken(path)) continue;
    if (place.account && locked(place.account) && !unlocks(place, value)) continue;
    const message = applied ? `${place.account}: ${plural(applied.size, "change")}` : `${place.account ?? "book"}: settings`;
    const id = await remote.write(path, encode(value), message, files.get(path));
    await store.sent(path, id, value, applied);
    pushed += applied ? applied.size : 1;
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
