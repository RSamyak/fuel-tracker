// Fakes for tests: a key-value store in memory, and a repo in memory that refuses a stale write, as
// GitHub does.  An app tests its reducer through the real store and sync with these.

export function memoryKv() {
  const map = new Map();
  return {
    read: async () => structuredClone([...map]),
    async write(changes) {
      for (const [key, value] of changes) value === undefined ? map.delete(key) : map.set(key, structuredClone(value));
    },
  };
}

export function memoryRepo() {
  const files = new Map();
  let version = 0;
  let writes = 0;
  const put = (path, text) => files.set(path, { id: `v${version++}`, text }).get(path).id;
  return {
    files: async () => new Map([...files].map(([path, { id }]) => [path, id])),
    read: async (id) => [...files.values()].find((file) => file.id === id).text,
    async write(path, text, message, id) {
      if (files.has(path) ? files.get(path).id !== id : id) throw Object.assign(new Error(`${path} changed`), { status: 409 });
      writes += 1;
      return put(path, text);
    },
    // For the test: what the repo holds, and changes made to it by hand.
    paths: () => [...files.keys()].sort(),
    text: (path) => files.get(path)?.text,
    edit: put,
    remove: (path) => files.delete(path),
    get writes() {
      return writes;
    },
  };
}
