import test from "node:test";
import assert from "node:assert/strict";
import { csv, json } from "./table.js";

const table = {
  columns: ["item", "note", "n"],
  rows: [
    { item: "Milk", note: 'two, "litres"', n: 2 },
    { item: "Bread", note: "line one\nline two", n: null },
  ],
};

test("csv quotes commas, quotes, and newlines, and keeps numbers plain", () => {
  assert.equal(csv(table), `\uFEFFitem,note,n\r\nMilk,"two, ""litres""",2\r\nBread,"line one\nline two",\r\n`);
});

test("an empty table is a header", () => {
  assert.equal(csv({ columns: ["item"], rows: [] }), "\uFEFFitem\r\n");
});

test("json is the same rows, with missing cells as null", () => {
  assert.deepEqual(JSON.parse(json(table)), [
    { item: "Milk", note: 'two, "litres"', n: 2 },
    { item: "Bread", note: "line one\nline two", n: null },
  ]);
});
