import test from "node:test";
import assert from "node:assert/strict";
import { fold } from "../lib/book.js";
import { fill, initial, measure, months, reduce, rows, show, snapshot, summary, trends } from "./fuel.js";

const car = { distance: "km", volume: "L", currency: "INR" };
const entry = (id, date, odometer, volume, amount, rest = {}) =>
  fill({ entry: id, date, odometer, volume, amount, brand: "", location: "", full: true, gap: false, ...rest });
const book = (...fills) => fold(
  [{ kind: "units", ...car }, ...fills].map((event, i) => ({ at: `2026-01-01T00:00:0${i}.000Z`, device: "a", ...event })),
  { reduce, initial },
  "car",
).state;

test("a full tank measures back to the last full tank, counting partials between", () => {
  const [first, partial, full] = rows(book(
    entry("a", "2026-01-01", 1000, "40.000", "4000.00"),
    entry("b", "2026-01-10", 1100, "10.000", "1000.00", { full: false }),
    entry("c", "2026-01-20", 1500, "30.000", "3000.00"),
  ));
  assert.equal(first.efficiency, null);
  assert.equal(partial.efficiency, null);
  assert.equal(full.distance, 500n);
  assert.equal(show.efficiency(full.efficiency, car), "12.50 km/L");
  assert.equal(show.price(full.price, car), "₹100.00/L");
});

test("a fill without a reading joins the stretch around it, and the average weighs stretches by distance", () => {
  const measured = rows(book(
    entry("a", "2026-01-01", 1000, "40.000", "4000.00"),
    entry("b", "2026-01-10", null, "20.000", "2000.00"),
    entry("c", "2026-01-20", 1600, "30.000", "3000.00"),
    entry("d", "2026-01-25", 1700, "10.000", "1000.00"),
  ));
  assert.deepEqual(measured.map((row) => row.efficiency && show.efficiency(row.efficiency, car)), [null, null, "12.00 km/L", "10.00 km/L"]);
  assert.equal(show.efficiency(summary(measured).efficiency, car), "11.67 km/L");
  const { efficiency, price } = trends(measured);
  assert.deepEqual(efficiency, [{ date: "2026-01-20", value: 1200n }, { date: "2026-01-25", value: 1000n }]);
  assert.deepEqual(price.map(({ value }) => value), [10_000n, 10_000n, 10_000n, 10_000n]);
});

test("a gap after the last full tank leaves the distance unknown; one before it does not", () => {
  const after = measure([entry("a", "2026-01-01", 1000, "40.000", "4000.00"), entry("b", "2026-01-20", 1500, "30.000", "3000.00", { gap: true })], car);
  assert.equal(after[1].efficiency, null);
  const before = measure([entry("a", "2026-01-01", 1000, "40.000", "4000.00", { gap: true }), entry("b", "2026-01-20", 1500, "30.000", "3000.00")], car);
  assert.equal(show.efficiency(before[1].efficiency, car), "16.67 km/L");
});

test("a removed fill drops out of the log, the measure, and the snapshot", () => {
  const partial = entry("b", "2026-01-10", 1100, "10.000", "1000.00", { full: false });
  const state = book(
    entry("a", "2026-01-01", 1000, "40.000", "4000.00"),
    partial,
    fill(partial, { void: true }),
    entry("c", "2026-01-20", 1500, "30.000", "3000.00"),
  );
  assert.equal(show.efficiency(rows(state).at(-1).efficiency, car), "16.67 km/L");
  assert.deepEqual(snapshot(state).rows.map((row) => [row.date, row.volume, row.efficiency]), [
    ["2026-01-01", "40.000", null],
    ["2026-01-20", "30.000", "16.67"],
  ]);
});

test("changing the units relabels every fill", () => {
  const state = book(entry("a", "2026-01-01", 1000, "40.000", "4000.00"), { kind: "units", distance: "mi", volume: "gal", currency: "USD" });
  const [row] = rows(state);
  assert.equal(show.money(row.cost, state.units), "$4,000.00");
  assert.equal(show.volume(row.milli, state.units), "40.000 gal");
});

test("the summary averages over the months with fills", () => {
  const measured = rows(book(
    entry("a", "2026-01-01", 1000, "40.000", "4000.00"),
    entry("b", "2026-02-01", 1500, "30.000", "3000.00"),
  ));
  const sums = summary(measured);
  assert.equal(sums.count, 2);
  assert.equal(show.money(sums.cost, car), "₹3,500.00");
  assert.equal(show.volume(sums.milli, car), "35.000 L");
  assert.equal(show.efficiency(sums.efficiency, car), "16.67 km/L");
  assert.deepEqual(months(measured).map(({ month, cost }) => [month, cost]), [["2026-01", 400_000n], ["2026-02", 300_000n]]);
});
