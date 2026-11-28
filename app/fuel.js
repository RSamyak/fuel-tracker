// A vehicle is an account; its units sit in its settings, and each fill-up is a row.  Volumes are counted
// in thousandths and money in minor units, so every sum is exact.
import { decimal, decimals, money, units } from "../lib/money.js";

// Changing the units relabels what was entered; nothing is converted.  Every currency offered has two
// decimals, so an amount keeps its meaning under any of them.
export const SYSTEMS = [{ distance: "km", volume: "L" }, { distance: "mi", volume: "gal" }];
export const CURRENCIES = Intl.supportedValuesOf("currency").filter((code) => decimals(code) === 2);

// A vehicle's units, once chosen.
export const vehicleOf = (info) => (info?.distance ? { distance: info.distance, volume: info.volume, currency: info.currency } : null);

// A year of fills to a file.
export const chunk = (fill) => fill.date.slice(0, 4);

// On one day, fills with a reading go by it, before those without; then in the order entered.
const read = (fill) => fill.odometer ?? Infinity;
export const driven = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : read(a) - read(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const divide = (n, d) => (n + d / 2n) / d;
const marks = (fill) => fill.full && fill.odometer != null;

// Fills in the order driven.  A full tank with a reading measures back to the last full tank with one;
// the fuel used is every fill after that, read or not.  A gap after it leaves the stretch unknown.
export function measure(fills, vehicle) {
  const digits = decimals(vehicle.currency);
  const done = [];
  for (const each of [...fills].sort(driven)) {
    const milli = units(each.volume, 3);
    const cost = units(each.amount, digits);
    let distance = null;
    let used = null;
    if (marks(each)) {
      let burned = milli;
      let broken = each.gap;
      for (let i = done.length - 1; i >= 0 && !broken; i -= 1) {
        const prior = done[i];
        if (marks(prior)) {
          const span = BigInt(each.odometer - prior.odometer);
          if (span > 0n) [distance, used] = [span, burned];
          break;
        }
        burned += prior.milli;
        broken = prior.gap;
      }
    }
    done.push({ ...each, milli, cost, distance, used, efficiency: efficiency(distance, used), price: divide(cost * 1000n, milli) });
  }
  return done;
}

// Distance per unit of volume, in hundredths.
const efficiency = (distance, used) => (distance == null ? null : divide(distance * 100_000n, used));

export function summary(measured) {
  if (!measured.length) return null;
  const months = BigInt(new Set(measured.map((row) => row.date.slice(0, 7))).size);
  const milli = measured.reduce((n, row) => n + row.milli, 0n);
  const cost = measured.reduce((n, row) => n + row.cost, 0n);
  const rated = measured.filter((row) => row.distance != null);
  return {
    count: measured.length,
    cost: divide(cost, months),
    milli: divide(milli, months),
    price: divide(cost * 1000n, milli),
    efficiency: rated.length
      ? efficiency(rated.reduce((n, row) => n + row.distance, 0n), rated.reduce((n, row) => n + row.used, 0n))
      : null,
  };
}

export function months(measured) {
  const totals = new Map();
  for (const row of measured) {
    const key = row.date.slice(0, 7);
    totals.set(key, (totals.get(key) ?? 0n) + row.cost);
  }
  return [...totals].map(([month, cost]) => ({ month, cost }));
}

// Points to chart: each measured stretch's efficiency, at the fill that ends it, and each fill's price.
export const trends = (measured) => ({
  efficiency: measured.filter((row) => row.efficiency != null).map(({ date, efficiency }) => ({ date, value: efficiency })),
  price: measured.map(({ date, price }) => ({ date, value: price })),
});

const MONTH = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric" });
const rate = (vehicle) => (vehicle.distance === "mi" && vehicle.volume === "gal" ? "mpg" : `${vehicle.distance}/${vehicle.volume}`);

export const show = {
  month: (month) => MONTH.format(new Date(`${month}-01T00:00`)),
  money: (n, vehicle) => money(n, vehicle.currency),
  volume: (milli, vehicle) => `${decimal(milli, 3)} ${vehicle.volume}`,
  price: (n, vehicle) => `${money(n, vehicle.currency)}/${vehicle.volume}`,
  distance: (n, vehicle) => (n == null ? "—" : `${n} ${vehicle.distance}`),
  efficiency: (n, vehicle) => (n == null ? "—" : `${decimal(n, 2)} ${rate(vehicle)}`),
};

export function snapshot(fills, info) {
  const vehicle = vehicleOf(info);
  return {
    columns: ["date", "odometer", "volume", "amount", "currency", "brand", "location", "full", "gap", "distance", "efficiency"],
    rows: (vehicle ? measure(fills, vehicle) : []).map((row) => ({
      date: row.date,
      odometer: row.odometer,
      volume: row.volume,
      amount: row.amount,
      currency: vehicle.currency,
      brand: row.brand,
      location: row.location,
      full: row.full,
      gap: row.gap,
      distance: row.distance == null ? null : Number(row.distance),
      efficiency: row.efficiency == null ? null : decimal(row.efficiency, 2),
    })),
  };
}
