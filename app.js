// The example page.  Replace it, list.js, and the sections in index.html with the app's own.
import { newId } from "./lekha/entries.js";
import { open } from "./lekha/lekha.js";
import { adder, ask, card, h } from "./lekha/ui.js";
import { done, initial, pending, reduce, snapshot } from "./list.js";

let lekha;
const add = adder("Add an item", (text) => lekha.append({ kind: "item", entry: newId(), text, done: false }));
const adding = card(null, add);
const [todo, finished] = [h("div", { className: "contents" }), h("div", { className: "contents" })];
document.getElementById("list").append(adding, todo);
document.getElementById("done").append(finished);

// Each change writes the whole item again, as its new version.
const change = (item, changes) => lekha.append({ kind: "item", entry: item.entry, text: item.text, done: item.done, ...changes });

async function edit(item) {
  const text = await ask("Edit item", { input: "Item", value: item.text, ok: "Save" });
  if (text) change(item, { text });
}

const row = (item, locked) =>
  h("li", { className: "item" },
    h("button", { type: "button", className: item.done ? "text done" : "text", disabled: locked, onclick: () => change(item, { done: !item.done }) }, item.text),
    !locked && h("button", { type: "button", className: "btn link", onclick: () => edit(item) }, "Edit"),
    !locked && h("button", { type: "button", className: "btn x", "aria-label": `Remove ${item.text}`, onclick: () => change(item, { void: true }) }, "×"));

const list = (items, empty, locked) => card(null, items.length ? h("ul", { className: "list" }, items.map((item) => row(item, locked))) : h("p", { className: "empty" }, empty));

function render(current) {
  lekha = current;
  const { state, info } = lekha;
  adding.hidden = info.locked;
  todo.replaceChildren(list(pending(state), "Nothing to do.", info.locked));
  finished.replaceChildren(list(done(state), "Nothing done yet.", info.locked));
}

open({ name: "List", noun: "list", reduce, initial, render, snapshot });
