// The layout of a book in its repo.  The only file that spells a path.
//
//   <book>/log/<device>/<yyyy-mm>.jsonl
//
// One event per line, in the order written.  Only the device a file is named for writes to it, so two
// devices never write the same file.  An event is `{ at, device, kind, ... }`; the rest is the app's.

const NAME = "[a-z0-9]+(?:-[a-z0-9]+)*";
const FILE = new RegExp(`^(${NAME})/log/(${NAME})/(\\d{4}-\\d{2})\\.jsonl$`);

export const isName = (text) => new RegExp(`^${NAME}$`).test(text);
export const slugify = (text) => String(text).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const pathOf = (book, device, at) => `${book}/log/${device}/${at.slice(0, 7)}.jsonl`;

export function parsePath(path) {
  const match = FILE.exec(path);
  return match && { book: match[1], device: match[2], month: match[3] };
}

// The order every device folds a book in: by time, then by device.
export const byTime = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.device < b.device ? -1 : a.device > b.device ? 1 : 0);

export const encode = (events) => events.map((event) => `${JSON.stringify(event)}\n`).join("");

const isEvent = (event) => typeof event?.at === "string" && typeof event.device === "string" && typeof event.kind === "string";

// A line that is not an event is counted and skipped, never fatal.
export function decode(text) {
  const events = [];
  let bad = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line);
      if (isEvent(event)) events.push(event);
      else bad += 1;
    } catch {
      bad += 1;
    }
  }
  return { events, bad };
}
