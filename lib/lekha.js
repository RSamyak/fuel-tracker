// A lekha: a page over a book of accounts, kept as JSON files in a repo the owner controls.
//
//   open({ name, noun, chunk, sort, render, snapshot, settings })
//
// The repo is the book.  Each account is a folder holding its settings and its rows.  The app draws the
// open account and changes its rows.  This file holds the rest together: the accounts, the link to the
// repo, and when to sync.  shell.js draws the frame around the app.
//
//   name      the app's title.
//   noun      what an account is called here, such as "trip".  "account" by default.
//   chunk     (row) → the file the row belongs in.  "all" by default; a year or a month for a large account.
//   sort      (a, b) → order of rows.  By date, then id, by default.
//   render    (lekha) → void.  Draws the open account into the app's sections.
//   snapshot  (rows, info) → { columns, rows }.  The account as it stands, downloaded as CSV and as JSON.
//   settings  (lekha) → nodes.  The app's own controls for the open account, in its card in Settings.
import { BOOK, accountPath, slugify } from "./layout.js";
import { readLink, writeLink } from "./link.js";
import { createGitHub } from "./remote-github.js";
import { allowFolder, createFolder, pickFolder } from "./remote-folder.js";
import { mount } from "./shell.js";
import { createStore, idbKv } from "./store.js";
import { sync } from "./sync.js";

const HERE = new URL(".", location.href);
const SOON = 3000;
const OFTEN = 60_000;

const author = (name) => name && { name, email: `${slugify(name) || "device"}@lekha.invalid` };
const standalone = () => navigator.standalone || matchMedia("(display-mode: standalone)").matches;

export async function open(app) {
  const store = await createStore(idbKv(`lekha:${HERE.pathname}`), { chunk: app.chunk, sort: app.sort });
  const listeners = new Set();
  let account;
  let syncing = false, again = false, problem = "", needsAccess = false, soon;

  // "local" when this page changed something; "arrived" when the repo did; "status" for the header only.
  const emit = (why) => listeners.forEach((listener) => listener(why));
  const pick = (wanted) => (store.accounts().includes(wanted) ? wanted : store.accounts()[0] ?? null);
  const infoOf = (slug) => ({ name: slug, locked: false, ...store.doc(accountPath(slug)) });

  function changed() {
    emit("local");
    clearTimeout(soon);
    soon = setTimeout(run, SOON);
  }

  function writable(force) {
    if (!account) throw new Error(`No ${lekha.noun} is open.`);
    if (lekha.info.locked && !force) throw new Error(`This ${lekha.noun} is locked.`);
  }

  async function update(slug, patch, { force = false } = {}) {
    writable(force);
    await store.setDoc(accountPath(slug), { ...store.doc(accountPath(slug)), ...patch });
    changed();
  }

  const remoteOf = (link) => (link.folder ? createFolder(link.folder) : createGitHub({ ...link, author: author(store.get("name")) }));

  async function run() {
    const link = store.get("link");
    if (!link) return emit("status");
    if (syncing) return void (again = true);
    syncing = true;
    emit("status");
    let pulled = 0;
    try {
      const result = await sync(store, remoteOf(link), { locked: (slug) => store.seenDoc(accountPath(slug))?.locked ?? false });
      pulled = result.pulled;
      result.notices.forEach((notice) => lekha.say(notice));
      await store.set("synced", new Date().toISOString());
      [problem, needsAccess] = ["", false];
    } catch (error) {
      needsAccess = Boolean(link.folder) && error.status === 403;
      problem = error.status === 401 ? "GitHub refused the token." : navigator.onLine || link.folder ? error.message : "";
    }
    syncing = false;
    if (!store.accounts().includes(account)) account = pick(store.get("opened"));
    emit(pulled ? "arrived" : "status");
    if (again) {
      again = false;
      run();
    }
  }

  // A link from the address or pasted in.  Its name and account are taken only when this device has none.
  async function adopt({ repo, token, name, account: wanted }) {
    await store.set("link", { repo, token });
    if (name && !store.get("name")) await store.set("name", name);
    if (wanted) {
      account = wanted;
      await store.set("opened", wanted);
    }
    // The Home Screen icon keeps this address, and none of Safari's storage.  Leave the link in Safari so
    // Add to Home Screen can hand it to the icon; once installed, take it out of the address.
    if (standalone()) history.replaceState(null, "", `${location.pathname}${location.search}`);
    emit("local");
    run();
  }

  const lekha = {
    app,
    noun: app.noun ?? "account",
    store,
    get account() { return account; },
    get info() { return account ? infoOf(account) : null; },
    get settings() { return store.doc(BOOK)?.settings ?? {}; },
    get link() { return store.get("link"); },
    get name() { return store.get("name") ?? ""; },
    get status() {
      const link = store.get("link");
      const waiting = store.unsent();
      const [words, tone] = !link ? ["Local only", ""]
        : syncing ? ["Syncing…", ""]
        : needsAccess ? ["Tap to allow folder", "wait"]
        : problem ? ["Sync failed", "bad"]
        : !navigator.onLine && link.repo ? [waiting ? `Offline · ${waiting} to send` : "Offline", "wait"]
        : waiting ? [`${waiting} to send`, "wait"]
        : ["Synced", "good"];
      return { words, tone, problem, needsAccess, waiting };
    },

    accounts: () => store.accounts().map((slug) => ({ slug, ...infoOf(slug) })),
    rows: (slug = account) => (slug ? store.rows(slug) : []),
    allRows: () => store.accounts().flatMap((slug) => store.rows(slug).map((row) => ({ ...row, account: slug }))),

    async put(row, slug = account) {
      writable();
      await store.put(slug, row);
      changed();
    },
    async remove(id, slug = account) {
      writable();
      await store.remove(slug, id);
      changed();
    },
    update: (patch) => update(account, patch),
    rename: (name) => update(account, { name }),
    lock: (locked) => update(account, { locked }, { force: true }),
    async setSettings(patch) {
      await store.setDoc(BOOK, { ...store.doc(BOOK), settings: { ...lekha.settings, ...patch } });
      changed();
    },

    async open(slug) {
      account = slug;
      await store.set("opened", slug);
      emit("local");
    },
    async create(title, settings = {}) {
      const base = slugify(title) || lekha.noun;
      let slug = base;
      for (let n = 2; store.accounts().includes(slug); n += 1) slug = `${base}-${n}`;
      account = slug;
      await store.set("opened", slug);
      await update(slug, { name: title.trim(), ...settings }, { force: true });
    },

    sync: run,
    async connect(link) {
      const tried = { ...link, repo: link.repo.trim(), token: link.token.trim() };
      try {
        await createGitHub(tried).files();
      } catch (error) {
        throw new Error(error.status === 401 ? "GitHub refused the token." : error.status === 404 ? "No such repo, or the token cannot see it." : error.message);
      }
      await adopt(tried);
    },
    async useFolder() {
      const handle = await pickFolder();
      await createFolder(handle).files();
      await store.set("link", { folder: handle });
      run();
    },
    async allow() {
      if (await allowFolder(store.get("link").folder)) run();
    },
    async disconnect() {
      await store.set("link", null);
      [problem, needsAccess] = ["", false];
      emit("local");
    },
    async reset() {
      if (syncing) throw new Error("Wait for the sync to finish.");
      await store.reset();
      account = pick(null);
      emit("local");
      run();
    },
    shareLink: () => writeLink(`${location.origin}${location.pathname}`, { ...store.get("link"), name: store.get("name"), account }),
    async setName(name) {
      await store.set("name", name.trim() || null);
      emit("local");
    },

    on: (listener) => listeners.add(listener),
    say: (message) => console.info(message),
  };

  mount(lekha);
  account = pick(store.get("opened"));
  emit("local");
  const linked = readLink(location.hash);
  if (linked) await adopt(linked);
  else run();

  addEventListener("hashchange", () => {
    const link = readLink(location.hash);
    if (link) adopt(link);
  });
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible") return;
    await store.reload();
    if (!store.accounts().includes(account)) account = pick(store.get("opened"));
    emit("arrived");
    run();
  });
  addEventListener("online", run);
  addEventListener("offline", () => emit("status"));
  setInterval(() => document.visibilityState === "visible" && run(), OFTEN);

  navigator.storage?.persist?.();
  navigator.serviceWorker?.register("./sw.js").then(() => navigator.serviceWorker.ready).then((registration) =>
    registration.active?.postMessage([location.href.split("#")[0], ...performance.getEntriesByType("resource").map((entry) => entry.name)]));

  return lekha;
}
