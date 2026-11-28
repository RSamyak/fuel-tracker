// The fuel page: a vehicle's units, its fill-ups, and what they add up to.
import { day, isDate, today } from "../lib/dates.js";
import { newId, standing } from "../lib/entries.js";
import { open } from "../lib/lekha.js";
import { decimal, decimals, units } from "../lib/money.js";
import { ask, button, card, field, h, plural, toast } from "../lib/ui.js";
import { PRESETS, fill, initial, measure, months, reduce, rows, show, snapshot, summary } from "./fuel.js";

let lekha;

const input = (name, props = {}) => h("input", { name, autocomplete: "off", ...props });
const check = (name, label, props = {}) => h("label", { className: "check" }, input(name, { type: "checkbox", ...props }), label);
const note = h("p", { className: "meta" });
const fieldset = h("fieldset", {},
  h("div", { className: "grid" },
    field("Date", input("date", { type: "date", required: true })),
    field("Odometer", input("odometer", { inputMode: "numeric", required: true })),
    field("Cost", input("amount", { inputMode: "decimal", required: true })),
    field("Volume", input("volume", { inputMode: "decimal", required: true })),
    field("Brand", input("brand")),
    field("Location", input("location"))),
  check("full", "Full tank", { defaultChecked: true }),
  check("gap", "Fills missing before this one"),
  note,
  h("button", { className: "btn primary" }, "Add fill"));
const form = h("form", { oninput: preview, onsubmit: add }, fieldset);

const unitsCard = card("Units");
const adding = card("Add a fill", form);
const [fills, totals] = [h("div", { className: "contents" }), h("div", { className: "contents" })];
document.getElementById("log").append(unitsCard, adding, fills);
document.getElementById("summary").append(totals);

const positive = (name, digits) => {
  const n = units(form.elements[name].value, digits);
  if (n <= 0n) throw new RangeError("Odometer, cost, and volume must be more than zero.");
  return n;
};

function entered(vehicle) {
  const digits = decimals(vehicle.currency);
  const text = (name) => form.elements[name].value.trim();
  if (!isDate(text("date"))) throw new RangeError("The date is missing.");
  return {
    date: text("date"),
    odometer: Number(positive("odometer", 0)),
    amount: decimal(positive("amount", digits), digits),
    volume: decimal(positive("volume", 3), 3),
    brand: text("brand"),
    location: text("location"),
    full: form.elements.full.checked,
    gap: form.elements.gap.checked,
  };
}

function preview() {
  const vehicle = lekha?.state.units;
  if (!vehicle || !["odometer", "amount", "volume"].every((name) => form.elements[name].value.trim())) return void (note.textContent = "");
  try {
    const draft = { entry: "", ...entered(vehicle) };
    const row = measure([...standing(lekha.state.fills), draft], vehicle).find((each) => each.entry === "");
    note.textContent = [show.price(row.price, vehicle), show.distance(row.distance, vehicle), show.efficiency(row.efficiency, vehicle)].join(" · ");
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    note.textContent = error.message;
  }
}

function add(event) {
  event.preventDefault();
  try {
    lekha.append(fill({ entry: newId(), ...entered(lekha.state.units) }));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return toast(error.message);
  }
  form.reset();
  form.elements.date.value = today();
  preview();
}

async function remove(row, vehicle) {
  if (await ask(`Remove the fill on ${day(row.date)} at ${row.odometer} ${vehicle.distance}?`, { ok: "Remove", danger: true })) {
    lekha.append(fill(row, { void: true }));
  }
}

const fillRow = (row, vehicle, locked) =>
  h("li", { className: "fill" },
    h("div", {},
      h("strong", {}, day(row.date)),
      h("span", { className: "meta" }, [`${row.odometer} ${vehicle.distance}`, row.brand, row.location, !row.full && "partial", row.gap && "after a gap"].filter(Boolean).join(" · "))),
    h("div", { className: "nums" },
      h("span", {}, show.money(row.cost, vehicle)),
      h("span", {}, show.volume(row.milli, vehicle)),
      h("span", {}, show.efficiency(row.efficiency, vehicle))),
    !locked && h("button", { type: "button", className: "btn x", "aria-label": `Remove the fill on ${day(row.date)}`, onclick: () => remove(row, vehicle) }, "×"));

const stat = (label, value) => h("div", {}, h("span", {}, label), h("strong", {}, value));

function summaryCards(measured, vehicle) {
  const sums = summary(measured);
  if (!sums) return card(null, h("p", { className: "empty" }, "No fills yet."));
  const spent = months(measured);
  const most = spent.reduce((n, { cost }) => (cost > n ? cost : n), 1n);
  return [
    card(plural(sums.count, "fill"),
      h("div", { className: "stats" },
        stat("Average", show.efficiency(sums.efficiency, vehicle)),
        stat("Price", show.price(sums.price, vehicle)),
        stat("Cost a month", show.money(sums.cost, vehicle)),
        stat("Volume a month", show.volume(sums.milli, vehicle)))),
    card("By month", ...spent.reverse().map(({ month, cost }) =>
      h("div", { className: "month", style: `--w: ${Number((cost * 100n) / most)}` },
        h("span", {}, show.month(month)), h("i"), h("span", {}, show.money(cost, vehicle))))),
  ];
}

function render(current) {
  lekha = current;
  const { state, info } = lekha;
  const vehicle = state.units;
  unitsCard.hidden = Boolean(vehicle) || info.locked;
  unitsCard.replaceChildren(h("h2", {}, "Units"), h("div", { className: "row" },
    PRESETS.map(({ label, ...preset }) => button(label, () => lekha.append({ kind: "units", ...preset })))));
  adding.hidden = !vehicle;
  fieldset.disabled = info.locked;
  if (!form.elements.date.value) form.elements.date.value = today();
  preview();
  const measured = rows(state);
  fills.replaceChildren(card(null, measured.length
    ? h("ul", { className: "list" }, measured.toReversed().map((row) => fillRow(row, vehicle, info.locked)))
    : h("p", { className: "empty" }, vehicle ? "No fills yet." : "Choose the units first.")));
  totals.replaceChildren(...[summaryCards(measured, vehicle)].flat());
}

open({ name: "Fuel", noun: "vehicle", reduce, initial, render, snapshot });
