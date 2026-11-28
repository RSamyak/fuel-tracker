// A snapshot of a book: its current rows, and the order of their columns.  Cells are plain values.
// CSV follows RFC 4180, with a leading byte-order mark so a spreadsheet reads the encoding.

const text = (value) => (value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value));

const cell = (value) => {
  const raw = text(value);
  return /[",\n\r]/.test(raw) ? `"${raw.replaceAll('"', '""')}"` : raw;
};

export function csv({ columns, rows }) {
  const lines = [columns.map(cell).join(",")];
  for (const row of rows) lines.push(columns.map((key) => cell(row[key])).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function json({ columns, rows }) {
  const records = rows.map((row) => Object.fromEntries(columns.map((key) => [key, row[key] ?? null])));
  return `${JSON.stringify(records, null, 2)}\n`;
}
