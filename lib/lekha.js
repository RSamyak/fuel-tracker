// A lekha: a page over a log of events, kept in a repo the owner controls.
//
//   open({ name, noun, books, reduce, initial, render, snapshot })
//
// The app folds events into state and draws it.  This file holds the rest together: the books, the
// device, the link to the repo, and when to sync.  shell.js draws the frame around the app.
//
//   name      the app's title.
//   noun      what a book is called here, such as "trip".  "book" by default.
//   books     "one" for an app with a single book; many by default.
//   reduce    (state, event) → state, for the app's own events.
//   initial   () → the state of an empty book.
//   render    (lekha) → void.  Draws state into the app's sections.
//   snapshot  (state) → { columns, rows }.  The book as it stands, downloaded as CSV and as JSON.
//   settings  (lekha) → nodes.  The app's own controls for the open book, in its card in Settings.
import { about, fold, LOCK, NAME } from "./book.js";
import { readLink, writeLink } from "./link.js";
import { slugify } from "./log.js";
import { createGitHub } from "./remote-github.js";
import { allowFolder, createFolder, pickFolder } from "./remote-folder.js";
import { mount } from "./shell.js";
import { createStore, idbKv } from "./store.js";
import { sync } from "./sync.js";

const HERE = new URL(".", location.href);
const ONE = "main";
const SOON = 3000;
const OFTEN = 60_000;

const author = (name) => name && { name, email: `${slugify(name) || "device"}@lekha.invalid` };
const standalone = () => navigator.standalone || matchMedia("(display-mode: standalone)").matches;

export async function open(app) {
  const one = app.books === "one";
  const store = await createStore(idbKv(`lekha:${HERE.pathname}`));
  const listeners = new Set();
  let book, state, info;
  let syncing = false, again = false, problem = "", needsAccess = false, soon;

  // "local" when this page changed something; "arrived" when the repo did; "status" for the header only.
  const emit = (why) => listeners.forEach((listener) => listener(why));
  const pick = (wanted) => (one ? ONE : store.books().includes(wanted) ? wanted : store.books()[0] ?? null);
  const fallback = () => (one ? app.name : book);

  function refold(why) {
    ({ state, info } = book ? fold(store.events(book), app, fallback()) : { state: null, info: null });
    emit(why);
  }

  async function append(events, { force = false } = {}) {
    if (!book) throw new Error(`No ${lekha.noun} is open.`);
    if (info?.locked && !force) throw new Error(`This ${lekha.noun} is locked.`);
    const appended = await store.append(book, [].concat(events));
    refold("local");
    clearTimeout(soon);
    soon = setTimeout(run, SOON);
    return appended;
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
      const result = await sync(store, remoteOf(link), { locked: (slug) => about(store.received(slug), slug).locked });
      pulled = result.pulled;
      result.notices.forEach((notice) => lekha.say(notice));
      await store.set("synced", new Date().toISOString());
      [problem, needsAccess] = ["", false];
    } catch (error) {
      needsAccess = Boolean(link.folder) && error.status === 403;
      problem = error.status === 401 ? "GitHub refused the token." : navigator.onLine || link.folder ? error.message : "";
    }
    syncing = false;
    if (!one && !store.books().includes(book)) book = pick(store.get("opened"));
    refold(pulled ? "arrived" : "status");
    if (again) {
      again = false;
      run();
    }
  }

  // A link from the address or pasted in.  Its name and book are taken only when this device has none.
  async function adopt({ repo, token, name, book: wanted }) {
    await store.set("link", { repo, token });
    if (name && !store.get("name")) await store.set("name", name);
    if (wanted && !one) {
      book = wanted;
      await store.set("opened", wanted);
    }
    // The Home Screen icon keeps this address, and none of Safari's storage.  Leave the link in Safari so
    // Add to Home Screen can hand it to the icon; once installed, take it out of the address.
    if (standalone()) history.replaceState(null, "", `${location.pathname}${location.search}`);
    refold("local");
    run();
  }

  const lekha = {
    app,
    one,
    noun: app.noun ?? "book",
    store,
    get book() { return book; },
    get state() { return state; },
    get info() { return info; },
    get link() { return store.get("link"); },
    get name() { return store.get("name") ?? ""; },
    get status() {
      const link = store.get("link");
      const waiting = store.unsent().length;
      const [words, tone] = !link ? ["Local only", ""]
        : syncing ? ["Syncing…", ""]
        : needsAccess ? ["Tap to allow folder", "wait"]
        : problem ? ["Sync failed", "bad"]
        : !navigator.onLine && link.repo ? [waiting ? `Offline · ${waiting} to send` : "Offline", "wait"]
        : waiting ? [`${waiting} to send`, "wait"]
        : ["Synced", "good"];
      return { words, tone, problem, needsAccess, waiting };
    },

    books: () => (one ? [ONE] : store.books()).map((slug) => ({ slug, ...about(store.events(slug), one ? app.name : slug) })),
    append: (events) => append(events),
    rename: (name) => append({ kind: NAME, name }),
    lock: (locked) => append({ kind: LOCK, locked }, { force: true }),
    async open(slug) {
      book = slug;
      await store.set("opened", slug);
      refold("local");
    },
    async create(title) {
      const base = slugify(title) || lekha.noun;
      let slug = base;
      for (let n = 2; store.books().includes(slug); n += 1) slug = `${base}-${n}`;
      book = slug;
      await store.set("opened", slug);
      await append({ kind: NAME, name: title.trim() }, { force: true });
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
      book = pick(null);
      refold("local");
      run();
    },
    shareLink: () => writeLink(`${location.origin}${location.pathname}`, { ...store.get("link"), name: store.get("name"), book: one ? "" : book }),
    async setName(name) {
      await store.set("name", name.trim() || null);
      emit("local");
    },

    on: (listener) => listeners.add(listener),
    say: (message) => console.info(message),
  };

  mount(lekha);
  book = pick(store.get("opened"));
  refold("local");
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
    if (!one && !store.books().includes(book)) book = pick(store.get("opened"));
    refold("arrived");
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
