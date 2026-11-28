// A book's events, folded.  The template's own kinds name and lock the book; every other event is the
// app's, and goes to its `reduce`.  App kinds do not start with `lekha.`.

export const NAME = "lekha.name";
export const LOCK = "lekha.lock";

export function fold(events, { reduce, initial }, fallback) {
  let state = initial();
  const info = { name: fallback, locked: false };
  for (const event of events) {
    if (event.kind === NAME) info.name = event.name;
    else if (event.kind === LOCK) info.locked = event.locked;
    else state = reduce(state, event);
  }
  return { state, info };
}

export const about = (events, fallback) => fold(events, { reduce: () => null, initial: () => null }, fallback).info;
