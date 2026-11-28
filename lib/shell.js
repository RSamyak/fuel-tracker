// The frame around a lekha: header, tabs, the Settings tab, and notices.  The app draws only inside its
// own sections, `<section id="…" data-tab="…">` in <main>.  Settings is always the last tab.
import { when } from "./dates.js";
import { readLink } from "./link.js";
import { decode, encode } from "./log.js";
import { canPickFolder } from "./remote-folder.js";
import { csv, json } from "./table.js";
import { ask, button, card, download, field, h, pickFile, plural, seg, toast } from "./ui.js";

const NEW = "\u0000new";
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone || matchMedia("(display-mode: standalone)").matches;
const attempt = (promise) => promise.catch((error) => toast(error.message));

export function mount(lekha) {
  const { app } = lekha;
  const noun = lekha.noun;
  const main = document.querySelector("main");

  const settings = main.querySelector(":scope > #settings") ?? h("section", { id: "settings" });
  settings.setAttribute("data-tab", "Settings");
  const own = h("div", { className: "contents" });
  settings.append(own);
  main.append(settings);
  const sections = [...main.querySelectorAll(":scope > section[data-tab]")];
  const welcome = h("section", { className: "welcome", hidden: true });
  main.prepend(welcome);

  const title = h("h1", {}, app.name);
  const picker = h("select", { className: "books", "aria-label": capital(noun), onchange: choose });
  const locked = h("span", { className: "locked", hidden: true }, "Locked");
  const status = h("button", { type: "button", className: "status", onclick: tap });
  const nav = h("nav", {}, sections.map((section) => h("a", { href: `#${section.id}` }, section.dataset.tab)));
  document.body.prepend(h("div", { className: "chrome" }, h("header", {}, title, picker, locked, status), nav));

  lekha.say = toast;
  lekha.on(paint);
  addEventListener("hashchange", () => {
    route();
    scrollTo(0, 0);
  });
  addEventListener("error", (event) => toast(event.message));
  addEventListener("unhandledrejection", (event) => toast(event.reason?.message ?? String(event.reason)));

  // ---- Frame -------------------------------------------------------------

  const tab = () => sections.find((section) => `#${section.id}` === location.hash) ?? sections[0];

  function route() {
    const shown = tab();
    const empty = !lekha.book;
    welcome.hidden = !empty || shown === settings;
    for (const section of sections) section.hidden = section !== shown || (empty && section !== settings);
    for (const link of nav.children) {
      if (link.hash === `#${shown.id}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  }

  function paintChrome() {
    const books = lekha.books();
    picker.replaceChildren(
      ...books.map(({ slug, name }) => h("option", { value: slug, selected: slug === lekha.book }, name)),
      h("option", { value: NEW }, `New ${noun}…`));
    picker.hidden = lekha.one || !books.length;
    title.hidden = !picker.hidden;
    locked.hidden = !lekha.info?.locked;
    const { words, tone, problem } = lekha.status;
    status.textContent = words;
    status.className = `status ${tone}`.trim();
    status.title = problem;
    document.title = lekha.one || !lekha.info ? app.name : `${lekha.info.name} · ${app.name}`;
  }

  // What arrives from the repo waits while something is being typed, and is drawn when the typing stops.
  let owed = false;
  const typing = () => document.activeElement?.matches("input, textarea, select") && main.contains(document.activeElement);
  main.addEventListener("focusout", () => owed && setTimeout(() => draw("arrived")));

  function paint(why) {
    paintChrome();
    draw(why);
  }

  function draw(why) {
    if (why !== "local" && typing()) return void (owed = true);
    owed = false;
    route();
    if (!lekha.book) welcome.replaceChildren(h("p", {}, `No ${noun}s on this device yet.`), button(`New ${noun}`, create, "primary"), h("a", { href: "#settings", className: "hint" }, "Or connect a repo in Settings."));
    else if (why !== "status") app.render(lekha);
    own.replaceChildren(...[lekha.book && bookCard(), syncCard(), deviceCard()].filter(Boolean));
  }

  function tap() {
    const { needsAccess, problem } = lekha.status;
    if (needsAccess) attempt(lekha.allow());
    else if (lekha.link && !problem) lekha.sync();
    else location.hash = "#settings";
  }

  async function choose(event) {
    const next = event.target.value;
    event.target.value = lekha.book;
    if (next === NEW) create();
    else attempt(lekha.open(next));
  }

  async function create() {
    const name = await ask(`New ${noun}`, { input: "Name", ok: "Create" });
    if (name) await attempt(lekha.create(name));
  }

  // ---- Settings ----------------------------------------------------------

  function bookCard() {
    const { info } = lekha;
    return card(capital(noun),
      !lekha.one && field("Name", h("input", { value: info.name, disabled: info.locked, autocomplete: "off", onchange: (event) => event.target.value.trim() && attempt(lekha.rename(event.target.value.trim())) })),
      app.settings?.(lekha),
      h("div", { className: "row" },
        button(info.locked ? "Unlock" : "Lock", () => attempt(lekha.lock(!info.locked))),
        button("Export", () => download(`${lekha.book}.jsonl`, encode(lekha.store.events(lekha.book)))),
        button("CSV", () => saveSnapshot("csv")),
        button("JSON", () => saveSnapshot("json")),
        button("Import", importBook)),
      info.locked && h("p", { className: "hint" }, "Locked on every device."));
  }

  function saveSnapshot(kind) {
    const table = app.snapshot?.(lekha.state);
    if (!table) return toast("This app supplies no snapshot.");
    const name = lekha.book;
    if (kind === "csv") download(`${name}.csv`, csv(table), "text/csv");
    else download(`${name}.json`, json(table), "application/json");
  }

  async function importBook() {
    const text = await pickFile(".jsonl,text/plain");
    if (text == null) return;
    const { events, bad } = decode(text);
    if (!events.length) return toast("No events in that file.");
    if (!(await ask(`Add ${plural(events.length, "event")} to ${lekha.info.name}?`, { ok: "Add" }))) return;
    await attempt(lekha.append(events).then(() => toast(`Added ${plural(events.length, "event")}${bad ? `; ${plural(bad, "line")} skipped` : ""}.`)));
  }

  function syncCard() {
    const link = lekha.link;
    const { problem, needsAccess } = lekha.status;
    if (link) {
      const synced = lekha.store.get("synced");
      return card("Sync",
        h("p", {}, link.folder ? `With the folder ${link.folder.name}.` : `With ${link.repo}.`),
        synced && h("p", { className: "hint" }, `Matched it at ${when(synced)}.`),
        problem && h("p", { className: "error" }, problem),
        h("div", { className: "row" },
          needsAccess ? button("Allow access", () => attempt(lekha.allow()), "primary") : button("Sync now", () => lekha.sync()),
          link.repo && button("Share link", share)),
        h("div", { className: "row" },
          button("Reset this device", reset),
          h("span", { className: "grow" }),
          button("Disconnect", disconnect, "danger")),
        link.repo && h("p", { className: "hint" }, "The link holds the key to the repo.  Share it only with those who may edit."),
        link.repo && ios() && !standalone() && h("p", { className: "hint" }, "On iPhone, open the link in Safari, then Share, Add to Home Screen.  The icon keeps the link."));
    }

    const error = h("p", { className: "error", "aria-live": "polite" });
    const input = (placeholder, type = "text") => h("input", { type, placeholder, autocomplete: "off", autocapitalize: "none", spellcheck: false, oninput: fill });
    const [repo, token] = [input("owner/repo"), input("github_pat_…", "password")];
    let pasted = null;
    function fill(event) {
      const link = readLink(event.target.value);
      if (!link) return;
      pasted = link;
      [repo.value, token.value] = [link.repo, link.token];
    }
    async function connect() {
      error.textContent = "";
      const same = pasted?.repo === repo.value.trim() ? pasted : {};
      await lekha.connect({ ...same, repo: repo.value, token: token.value }).catch((e) => (error.textContent = e.message));
    }
    async function folder() {
      error.textContent = "";
      await lekha.useFolder().catch((e) => e.name === "AbortError" || (error.textContent = e.message));
    }
    return card("Sync",
      h("p", { className: "hint" }, "Paste a share link, or the repo and a token for it."),
      field("Repository", repo),
      field("Token", token),
      error,
      button("Connect", connect, "primary"),
      canPickFolder() && [h("p", { className: "hint" }, "Or keep the files in a folder on this computer, with no token."), button("Choose folder", folder)]);
  }

  async function share() {
    const url = lekha.shareLink();
    try {
      if (navigator.share) await navigator.share({ title: app.name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied");
      }
    } catch (error) {
      if (error.name !== "AbortError") toast("Could not share the link");
    }
  }

  async function reset() {
    const waiting = lekha.status.waiting;
    const loss = waiting ? `  ${plural(waiting, "unsent change")} will be lost.` : "";
    if (await ask(`Clear this device and fetch everything again from the repo?${loss}`, { ok: "Reset", danger: true })) attempt(lekha.reset());
  }

  async function disconnect() {
    if (await ask("Stop syncing this device?  What it holds stays here.", { ok: "Disconnect", danger: true })) attempt(lekha.disconnect());
  }

  function deviceCard() {
    return card("This device",
      field("Name", h("input", { value: lekha.name, placeholder: "Phone", autocomplete: "off", onchange: (event) => attempt(lekha.setName(event.target.value)) })),
      h("p", { className: "hint" }, "Labels this device's changes in the repo."),
      h("div", { className: "field" }, "Theme", seg([["", "System"], ["light", "Light"], ["dark", "Dark"]], globalThis.lekhaTheme.get(), (choice) => {
        globalThis.lekhaTheme.set(choice);
        draw("local");
      })));
  }
}
