// The share link.  It carries the repo and its token after `#`, so neither ever reaches a server.
//
//   <app>#repo=OWNER%2FREPO&token=TOKEN&name=DEVICE&book=BOOK

export function readLink(text) {
  const params = new URLSearchParams(String(text).split("#")[1] ?? "");
  const repo = params.get("repo");
  const token = params.get("token");
  return repo && token ? { repo, token, name: params.get("name") ?? "", book: params.get("book") ?? "" } : null;
}

export const writeLink = (base, { repo, token, name, book }) =>
  `${base}#${new URLSearchParams({ repo, token, ...(name && { name }), ...(book && { book }) })}`;
