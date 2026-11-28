// Dates as people read them, in Indian English.  A civil date is `YYYY-MM-DD`; a moment is an ISO time.

const DAY = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const WHEN = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const today = () => new Date().toLocaleDateString("en-CA");
export const day = (date) => DAY.format(new Date(`${date}T00:00`));
export const when = (at) => WHEN.format(new Date(at));

export function isDate(text) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const [y, m, d] = match.slice(1).map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
}
