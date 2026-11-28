// The pieces a lekha page is built from.  `lekha.css` styles them.

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter((child) => child != null && child !== false));
  return node;
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const card = (title, ...children) => h("section", { className: "card" }, title && h("h2", {}, title), ...children);
export const field = (label, ...controls) => h("label", { className: "field" }, label, ...controls);
export const button = (label, onclick, className = "") => h("button", { type: "button", className: `btn ${className}`.trim(), onclick }, label);
export const chip = (label, on, onclick) => h("button", { type: "button", className: `chip${on ? " on" : ""}`, onclick }, label);

export const choose = (options, value, onchange, props = {}) =>
  h("select", { ...props, onchange: (event) => onchange(event.target.value) }, options.map(([v, label]) => h("option", { value: v, selected: v === value }, label)));

export const seg = (options, value, onpick) =>
  h("div", { className: "seg", role: "group" }, options.map(([v, label]) => h("button", { type: "button", className: v === value ? "on" : "", onclick: () => onpick(v) }, label)));

// An input and an Add button.  Enter adds; the input clears and keeps the focus.
export function adder(placeholder, onadd) {
  const input = h("input", { className: "grow", placeholder, autocomplete: "off" });
  const add = () => {
    const value = input.value.trim();
    if (!value) return;
    input.value = "";
    onadd(value);
  };
  input.addEventListener("keydown", (event) => event.key === "Enter" && (event.preventDefault(), add()));
  return h("div", { className: "row" }, input, button("Add", add));
}

let toastTimer;
export function toast(message) {
  const node = document.getElementById("toast") ?? document.body.appendChild(h("p", { id: "toast", role: "status", hidden: true }));
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (node.hidden = true), 4000);
}

// A question in a dialog.  Resolves true, or the text typed when `input` is its placeholder; null if not.
export function ask(question, { ok = "OK", input, value = "", danger = false } = {}) {
  const entry = input && h("input", { placeholder: input, value, required: true, autocomplete: "off" });
  const dialog = h("dialog", {},
    h("form", { onsubmit: (event) => (event.preventDefault(), dialog.close("ok")) },
      h("p", {}, question),
      entry,
      h("div", { className: "actions" },
        h("button", { type: "button", className: "btn", onclick: () => dialog.close("") }, "Cancel"),
        h("button", { className: `btn ${danger ? "danger" : "primary"}` }, ok))));
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener("close", () => {
    dialog.remove();
    resolve(dialog.returnValue !== "ok" ? null : entry ? entry.value.trim() || null : true);
  }));
}

export function download(name, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url));
}

export const pickFile = (accept = "") => new Promise((resolve) => {
  const input = h("input", { type: "file", accept, oncancel: () => resolve(null) });
  input.addEventListener("change", async () => resolve(input.files[0] ? await input.files[0].text() : null));
  input.click();
});
