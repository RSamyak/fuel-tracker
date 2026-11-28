// The fuel page: a vehicle's units, its fill-ups, and what they add up to.
import { day, isDate, today } from "../lib/dates.js";
import { newId, standing } from "../lib/entries.js";
import { open } from "../lib/lekha.js";
import { decimal, decimals, units } from "../lib/money.js";
import { ask, button, card, choose, field, h, plural, seg, toast } from "../lib/ui.js";
import { CURRENCIES, SYSTEMS, fill, initial, measure, months, reduce, rows, show, snapshot, summary, trends } from "./fuel.js";

let lekha;
let editing = null;
let start = { ...SYSTEMS[0], currency: "INR" };

const input = (name, props = {}) => h("input", { name, autocomplete: "off", ...props });
const check = (name, label, props = {}) => h("label", { className: "check" }, input(name, { type: "checkbox", ...props }), label);
const heading = h("h2");
const note = h("p", { className: "meta" });
const save = h("button", { className: "btn primary" });
const cancel = button("Cancel", stopEditing);
const removing = button("Remove", remove, "danger");
const fieldset = h("fieldset", {},
  h("div", { className: "grid" },
    field("Date", input("date", { type: "date", required: true })),
    field("Odometer", input("odometer", { inputMode: "numeric", placeholder: "If known" })),
    field("Cost", input("amount", { inputMode: "decimal", required: true })),
    field("Volume", input("volume", { inputMode: "decimal", required: true })),
    field("Brand", input("brand")),
    field("Location", input("location"))),
  check("full", "Full tank", { defaultChecked: true }),
  check("gap", "Fills missing before this one"),
  note,
  h("div", { className: "row" }, save, cancel, h("span", { className: "grow" }), removing));
const form = h("form", { oninput: preview, onsubmit: submit }, fieldset);

const starting = h("div", { className: "contents" });
const adding = card(null, heading, form);
const [fills, totals] = [h("div", { className: "contents" }), h("div", { className: "contents" })];
document.getElementById("log").append(starting, adding, fills);
document.getElementById("summary").append(totals);
stopEditing();

// ---- Units ---------------------------------------------------------------

const unitsFields = (vehicle, change) => [
  h("div", { className: "field" }, "Units",
    seg(SYSTEMS.map(({ distance, volume }) => [distance, `${distance}, ${volume}`]), vehicle.distance,
      (distance) => change({ ...vehicle, ...SYSTEMS.find((system) => system.distance === distance) }))),
  field("Currency", choose(CURRENCIES.map((code) => [code, code]), vehicle.currency, (currency) => change({ ...vehicle, currency }))),
];

const setUnits = (vehicle) => lekha.append({ kind: "units", ...vehicle });

function settings({ state, info }) {
  const vehicle = state.units;
  if (!vehicle) return null;
  if (info.locked) return h("p", {}, `${vehicle.distance}, ${vehicle.volume}, ${vehicle.currency}`);
  return [...unitsFields(vehicle, setUnits), h("p", { className: "hint" }, "Relabels every fill.  Nothing is converted.")];
}

function startCard() {
  return card("Units",
    ...unitsFields(start, (next) => {
      start = next;
      starting.replaceChildren(startCard());
    }),
    button("Start", () => setUnits(start), "primary"));
}

// ---- The form: a new fill, or one being edited ------------------------------

const positive = (name, digits) => {
  const n = units(form.elements[name].value, digits);
  if (n <= 0n) throw new RangeError("Cost, volume, and odometer must be more than zero.");
  return n;
};

function entered(vehicle) {
  const digits = decimals(vehicle.currency);
  const text = (name) => form.elements[name].value.trim();
  if (!isDate(text("date"))) throw new RangeError("The date is missing.");
  return {
    date: text("date"),
    odometer: text("odometer") ? Number(positive("odometer", 0)) : null,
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
  if (!vehicle || !["amount", "volume"].every((name) => form.elements[name].value.trim())) return void (note.textContent = "");
  try {
    const others = standing(lekha.state.fills).filter((each) => each.entry !== editing);
    const row = measure([...others, { entry: "", ...entered(vehicle) }], vehicle).find((each) => each.entry === "");
    note.textContent = [show.price(row.price, vehicle), show.distance(row.distance, vehicle), show.efficiency(row.efficiency, vehicle)].join(" · ");
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    note.textContent = error.message;
  }
}

function mode() {
  heading.textContent = editing ? "Edit fill" : "Add a fill";
  save.textContent = editing ? "Save changes" : "Add fill";
  cancel.hidden = removing.hidden = !editing;
  preview();
}

function edit(row) {
  editing = row.entry;
  for (const name of ["date", "odometer", "amount", "volume", "brand", "location"]) form.elements[name].value = row[name] ?? "";
  form.elements.full.checked = row.full;
  form.elements.gap.checked = row.gap;
  mode();
  render(lekha);
  adding.scrollIntoView({ behavior: "smooth", block: "start" });
}

function stopEditing() {
  editing = null;
  form.reset();
  form.elements.date.value = today();
  mode();
  if (lekha) render(lekha);
}

function submit(event) {
  event.preventDefault();
  try {
    lekha.append(fill({ entry: editing ?? newId(), ...entered(lekha.state.units) }));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return toast(error.message);
  }
  stopEditing();
}

async function remove() {
  const row = lekha.state.fills.get(editing);
  if (await ask(`Remove the fill on ${day(row.date)}?  Its history stays.`, { ok: "Remove", danger: true })) {
    lekha.append(fill(row, { void: true }));
    stopEditing();
  }
}

// ---- Log and summary -------------------------------------------------------

const fillRow = (row, vehicle, locked) =>
  h("li", {},
    h("button", { type: "button", className: `fill${row.entry === editing ? " on" : ""}`, disabled: locked, onclick: () => edit(row) },
      h("span", {},
        h("strong", {}, day(row.date)),
        h("span", { className: "meta" }, [row.odometer != null && `${row.odometer} ${vehicle.distance}`, row.brand, row.location, !row.full && "partial", row.gap && "after a gap"].filter(Boolean).join(" · "))),
      h("span", { className: "nums" },
        h("span", {}, show.money(row.cost, vehicle)),
        h("span", {}, show.volume(row.milli, vehicle)),
        h("span", {}, show.efficiency(row.efficiency, vehicle)))));

const stat = (label, value) => h("div", {}, h("span", {}, label), h("strong", {}, value));

const svg = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
};

// A line through dated points.  Touching or pointing picks the nearest; the latest is picked at first.
function chart(title, points, format) {
  if (points.length < 2) return null;
  const [width, height, pad] = [300, 80, 5];
  const times = points.map(({ date }) => Date.parse(date));
  const values = points.map(({ value }) => Number(value));
  const [early, late, low, high] = [Math.min(...times), Math.max(...times), Math.min(...values), Math.max(...values)];
  const x = (t) => pad + ((t - early) / (late - early || 1)) * (width - 2 * pad);
  const y = (v) => height - pad - ((v - low) / (high - low || 1)) * (height - 2 * pad);
  const spots = points.map((_, i) => [x(times[i]), y(values[i])]);
  const marker = svg("circle", { r: 3.5 });
  const readout = h("p", { className: "readout" });
  const pick = (i) => {
    marker.setAttribute("cx", spots[i][0]);
    marker.setAttribute("cy", spots[i][1]);
    readout.textContent = `${day(points[i].date)} · ${format(points[i].value)}`;
  };
  const nearest = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * width;
    pick(spots.reduce((best, [sx], i) => (Math.abs(sx - at) < Math.abs(spots[best][0] - at) ? i : best), 0));
  };
  const plot = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": title },
    svg("polyline", { points: spots.map((spot) => spot.join(",")).join(" ") }), marker);
  plot.addEventListener("pointermove", nearest);
  plot.addEventListener("pointerdown", nearest);
  pick(points.length - 1);
  return card(title, readout, h("div", { className: "chart" }, plot),
    h("div", { className: "axis" }, h("span", {}, day(points[0].date)), h("span", {}, `${format(BigInt(low))} – ${format(BigInt(high))}`), h("span", {}, day(points.at(-1).date))));
}

function summaryCards(measured, vehicle) {
  const sums = summary(measured);
  if (!sums) return [card(null, h("p", { className: "empty" }, "No fills yet."))];
  const spent = months(measured);
  const most = spent.reduce((n, { cost }) => (cost > n ? cost : n), 1n);
  const trend = trends(measured);
  return [
    card(plural(sums.count, "fill"),
      h("div", { className: "stats" },
        stat("Average", show.efficiency(sums.efficiency, vehicle)),
        stat("Price", show.price(sums.price, vehicle)),
        stat("Cost a month", show.money(sums.cost, vehicle)),
        stat("Volume a month", show.volume(sums.milli, vehicle)))),
    chart("Efficiency", trend.efficiency, (n) => show.efficiency(n, vehicle)),
    chart("Price", trend.price, (n) => show.price(n, vehicle)),
    card("By month", ...spent.reverse().map(({ month, cost }) =>
      h("div", { className: "month", style: `--w: ${Number((cost * 100n) / most)}` },
        h("span", {}, show.month(month)), h("i"), h("span", {}, show.money(cost, vehicle))))),
  ].filter(Boolean);
}

function render(current) {
  lekha = current;
  const { state, info } = lekha;
  const vehicle = state.units;
  if (editing && (info.locked || !standing(state.fills).some((each) => each.entry === editing))) return stopEditing();
  starting.replaceChildren(...(vehicle || info.locked ? [] : [startCard()]));
  adding.hidden = !vehicle || info.locked;
  preview();
  const measured = rows(state);
  fills.replaceChildren(card(null, measured.length
    ? h("ul", { className: "list" }, measured.toReversed().map((row) => fillRow(row, vehicle, info.locked)))
    : h("p", { className: "empty" }, vehicle ? "No fills yet." : "Choose the units first.")));
  totals.replaceChildren(...summaryCards(measured, vehicle));
}

open({ name: "Fuel", noun: "vehicle", reduce, initial, render, snapshot, settings });
