import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../lib/store.js";
import { sync } from "../lib/sync.js";
import { memoryKv, memoryRepo } from "../lib/testing.js";
import { chunk, driven, measure, months, show, snapshot, summary, trends, vehicleOf } from "./fuel.js";

const car = { name: "Car", locked: false, distance: "km", volume: "L", currency: "INR" };
const fill = (id, date, odometer, volume, amount, rest = {}) =>
  ({ id, date, odometer, volume, amount, brand: "", location: "", full: true, gap: false, ...rest });

test("a full tank measures back to the last full tank, counting partials between", () => {
  const [first, partial, full] = measure([
    fill("a", "2026-01-01", 1000, "40.000", "4000.00"),
    fill("b", "2026-01-10", 1100, "10.000", "1000.00", { full: false }),
    fill("c", "2026-01-20", 1500, "30.000", "3000.00"),
  ], car);
  assert.equal(first.efficiency, null);
  assert.equal(partial.efficiency, null);
  assert.equal(full.distance, 500n);
  assert.equal(show.efficiency(full.efficiency, car), "12.50 km/L");
  assert.equal(show.price(full.price, car), "₹100.00/L");
});

test("a fill without a reading joins the stretch around it, and the average weighs stretches by distance", () => {
  const measured = measure([
    fill("a", "2026-01-01", 1000, "40.000", "4000.00"),
    fill("b", "2026-01-10", null, "20.000", "2000.00"),
    fill("c", "2026-01-20", 1600, "30.000", "3000.00"),
    fill("d", "2026-01-25", 1700, "10.000", "1000.00"),
  ], car);
  assert.deepEqual(measured.map((row) => row.efficiency && show.efficiency(row.efficiency, car)), [null, null, "12.00 km/L", "10.00 km/L"]);
  assert.equal(show.efficiency(summary(measured).efficiency, car), "11.67 km/L");
  const { efficiency, price } = trends(measured);
  assert.deepEqual(efficiency, [{ date: "2026-01-20", value: 1200n }, { date: "2026-01-25", value: 1000n }]);
  assert.deepEqual(price.map(({ value }) => value), [10_000n, 10_000n, 10_000n, 10_000n]);
});

test("a gap after the last full tank leaves the distance unknown; one before it does not", () => {
  const after = measure([fill("a", "2026-01-01", 1000, "40.000", "4000.00"), fill("b", "2026-01-20", 1500, "30.000", "3000.00", { gap: true })], car);
  assert.equal(after[1].efficiency, null);
  const before = measure([fill("a", "2026-01-01", 1000, "40.000", "4000.00", { gap: true }), fill("b", "2026-01-20", 1500, "30.000", "3000.00")], car);
  assert.equal(show.efficiency(before[1].efficiency, car), "16.67 km/L");
});

test("on one day, fills with a reading go by it, before those without; a year of fills shares a file", () => {
  const rows = [fill("z", "2026-01-01", null, "5.000", "500.00"), fill("y", "2026-01-01", 1200, "5.000", "500.00"), fill("x", "2026-01-01", 1100, "5.000", "500.00")];
  assert.deepEqual(rows.sort(driven).map((row) => row.id), ["x", "y", "z"]);
  assert.equal(chunk(rows[0]), "2026");
});

test("the snapshot relabels under the vehicle's units; a vehicle without units has none", () => {
  const fills = [fill("a", "2026-01-01", 1000, "40.000", "4000.00"), fill("b", "2026-01-20", 1500, "30.000", "3000.00")];
  assert.deepEqual(snapshot(fills, car).rows.map((row) => [row.date, row.volume, row.efficiency]), [["2026-01-01", "40.000", null], ["2026-01-20", "30.000", "16.67"]]);
  const truck = { ...car, distance: "mi", volume: "gal", currency: "USD" };
  const [row] = measure(fills, truck);
  assert.equal(show.money(row.cost, truck), "$4,000.00");
  assert.equal(show.volume(row.milli, truck), "40.000 gal");
  assert.equal(vehicleOf({ name: "New", locked: false }), null);
  assert.deepEqual(snapshot(fills, { name: "New" }).rows, []);
});

test("the summary averages over the months with fills", () => {
  const measured = measure([fill("a", "2026-01-01", 1000, "40.000", "4000.00"), fill("b", "2026-02-01", 1500, "30.000", "3000.00")], car);
  const sums = summary(measured);
  assert.equal(sums.count, 2);
  assert.equal(show.money(sums.cost, car), "₹3,500.00");
  assert.equal(show.volume(sums.milli, car), "35.000 L");
  assert.equal(show.efficiency(sums.efficiency, car), "16.67 km/L");
  assert.deepEqual(months(measured).map(({ month, cost }) => [month, cost]), [["2026-01", 400_000n], ["2026-02", 300_000n]]);
});

test("two devices: an edit on one and a fill on the other land in the same year's file", async () => {
  const repo = memoryRepo();
  const options = { chunk, sort: driven };
  const [phone, laptop] = [await createStore(memoryKv(), options), await createStore(memoryKv(), options)];
  await phone.setDoc("car/account.json", car);
  await phone.put("car", fill("a", "2026-01-01", 1000, "40.000", "4000.00"));
  await sync(phone, repo);
  await sync(laptop, repo);
  await laptop.put("car", fill("a", "2026-01-01", 1000, "40.000", "4100.00", { brand: "HP" }));
  await phone.put("car", fill("b", "2026-01-20", 1500, "30.000", "3000.00"));
  await sync(laptop, repo);
  await sync(phone, repo);
  await sync(laptop, repo);
  assert.deepEqual(repo.paths(), ["car/2026.json", "car/account.json"]);
  for (const store of [phone, laptop]) {
    const measured = measure(store.rows("car"), vehicleOf(store.doc("car/account.json")));
    assert.deepEqual(measured.map((row) => [row.id, row.brand, row.amount]), [["a", "HP", "4100.00"], ["b", "", "3000.00"]]);
    assert.equal(show.efficiency(measured[1].efficiency, car), "16.67 km/L");
  }
});
