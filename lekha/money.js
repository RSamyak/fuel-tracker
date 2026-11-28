// Exact amounts.  Money is a BigInt count of its currency's minor units, so every sum is exact.
// Written out in Indian grouping for INR and international grouping otherwise.

const places = new Map();
const formats = new Map();

export function decimals(currency) {
  if (!places.has(currency)) places.set(currency, new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits);
  return places.get(currency);
}

// "1234.5" in units of `digits` decimals: 123450n for two.
export function units(value, digits) {
  const text = String(value ?? "").trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new RangeError(text ? `not an amount: ${text}` : "an amount is missing");
  const [, sign, whole, fraction = ""] = match;
  if (fraction.length > digits) throw new RangeError(digits ? `at most ${digits} decimals: ${text}` : `whole numbers only: ${text}`);
  const n = BigInt(whole + fraction.padEnd(digits, "0"));
  return sign ? -n : n;
}

export function decimal(n, digits) {
  const text = (n < 0n ? -n : n).toString().padStart(digits + 1, "0");
  return (n < 0n ? "-" : "") + (digits ? `${text.slice(0, -digits)}.${text.slice(-digits)}` : text);
}

export function money(n, currency) {
  if (!formats.has(currency)) {
    const digits = decimals(currency);
    formats.set(currency, new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en", { style: "currency", currency, minimumFractionDigits: digits }));
  }
  return formats.get(currency).format(decimal(n, decimals(currency)));
}
