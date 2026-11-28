// The example book: a list.  Each item is an entry; adding, editing, striking, and removing are versions.
import { standing, track } from "./lekha/entries.js";

export const initial = () => ({ items: new Map() });

export function reduce(state, event) {
  if (event.kind === "item") track(state.items, event);
  return state;
}

export const pending = (state) => standing(state.items).filter((item) => !item.done);
export const done = (state) => standing(state.items).filter((item) => item.done);

// The book as it stands.  Superseded versions and withdrawn items are left out.
export function snapshot(state) {
  return {
    columns: ["entry", "text", "done", "created"],
    rows: standing(state.items).map(({ entry, text, done, created }) => ({ entry, text, done, created })),
  };
}
