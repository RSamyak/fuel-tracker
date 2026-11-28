// A folder on this computer as a store of files, with the same three methods as the GitHub remote.
// Needs the browser's File System Access API: Chrome, Edge, and Arc.
import { RemoteError } from "./remote-github.js";

// A file's id is where and when it last changed, which is enough to tell that it did.
const stamp = (path, file) => `${path}:${file.lastModified}:${file.size}`;

export const canPickFolder = () => typeof globalThis.showDirectoryPicker === "function";
export const pickFolder = () => showDirectoryPicker({ id: "lekha", mode: "readwrite" });
// The browser asks again on a later visit, and only allows that from a click.
export const allowFolder = async (handle) => (await handle.requestPermission({ mode: "readwrite" })) === "granted";

export function createFolder(root) {
  const handles = new Map();

  async function walk(dir, prefix, found) {
    for await (const [name, handle] of dir.entries()) {
      if (name.startsWith(".")) continue;
      const path = prefix + name;
      if (handle.kind === "directory") await walk(handle, `${path}/`, found);
      else if (name.endsWith(".jsonl")) {
        const id = stamp(path, await handle.getFile());
        found.set(path, id);
        handles.set(id, handle);
      }
    }
  }

  async function open(path) {
    const parts = path.split("/");
    let dir = root;
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
    return dir.getFileHandle(parts.at(-1), { create: true });
  }

  return {
    async files() {
      if ((await root.queryPermission({ mode: "readwrite" })) !== "granted") throw new RemoteError(403, "Allow access to the folder first.");
      const found = new Map();
      await walk(root, "", found);
      if ([...found.keys()].some((path) => path.startsWith("log/"))) throw new RemoteError(400, `${root.name} is a single book.  Choose the folder that holds the books.`);
      return found;
    },
    async read(id) {
      return (await handles.get(id).getFile()).text();
    },
    // Creates the file, or replaces it if `id` is its current id.  Returns the new id.
    async write(path, text, message, id) {
      const handle = await open(path);
      const file = await handle.getFile();
      if (file.size && stamp(path, file) !== id) throw new RemoteError(409, `${path} changed in the folder`);
      const out = await handle.createWritable();
      await out.write(text);
      await out.close();
      const next = stamp(path, await handle.getFile());
      handles.set(next, handle);
      return next;
    },
  };
}
