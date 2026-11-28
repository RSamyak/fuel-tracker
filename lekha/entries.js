// Entries that change.  Every event about an entry is a whole new version of it; the latest stands, and a
// version with `void: true` withdraws it.  Earlier versions stay, as its history.

export const newId = () => crypto.randomUUID().slice(0, 8);

export function track(entries, event) {
  const prior = entries.get(event.entry);
  entries.set(event.entry, { ...event, created: prior?.created ?? event.at, versions: [...(prior?.versions ?? []), event] });
  return entries;
}

export const standing = (entries) => [...entries.values()].filter((entry) => !entry.void);
