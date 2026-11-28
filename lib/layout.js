// The layout of a book in its repo.  The only file that spells a path.
//
//   book.json                  the app's book-wide settings.  Optional.
//   <account>/account.json     the account: its name, lock, and the app's settings for it
//   <account>/<chunk>.json     its rows, one span of them per file, sorted
//
// A row is a plain object with a string `id` and a `date`.  The rest is the app's.

const NAME = "[a-z0-9]+(?:-[a-z0-9]+)*";
const FILE = new RegExp(`^(?:(book)|(${NAME})/(${NAME}))\\.json$`);

export const isName = (text) => new RegExp(`^${NAME}$`).test(text);
export const slugify = (text) => String(text).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// Time first, so rows made on one day sort in the order they were made.
export const newId = (now = Date.now()) => now.toString(36) + crypto.randomUUID().slice(0, 4);

export const BOOK = "book.json";
export const accountPath = (account) => `${account}/account.json`;
export const chunkPath = (account, chunk) => `${account}/${chunk}.json`;

export function parsePath(path) {
  const match = FILE.exec(path);
  if (!match) return null;
  if (match[1]) return { kind: "book" };
  const [, , account, file] = match;
  return file === "account" ? { kind: "account", account } : { kind: "chunk", account, chunk: file };
}

// The order rows keep in a file, and the order the app reads them in: by date, then id.
export const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export const encode = (value) => `${JSON.stringify(value, null, 2)}\n`;

const isRow = (row) => row != null && typeof row === "object" && !Array.isArray(row) && typeof row.id === "string" && typeof row.date === "string";
const isDoc = (doc) => doc != null && typeof doc === "object" && !Array.isArray(doc);

// The file's value, or null when it is not what its path says it is.  A broken file is never overwritten.
export function decode(text, kind) {
  try {
    const value = JSON.parse(text);
    if (kind === "chunk") return Array.isArray(value) && value.every(isRow) ? value : null;
    return isDoc(value) ? value : null;
  } catch {
    return null;
  }
}
