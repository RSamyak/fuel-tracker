// The share link.  It carries the repo and its token after `#`, so neither ever reaches a server.
//
//   <app>#repo=OWNER%2FREPO&token=TOKEN&name=DEVICE&account=ACCOUNT

export function readLink(text) {
  const params = new URLSearchParams(String(text).split("#")[1] ?? "");
  const repo = params.get("repo");
  const token = params.get("token");
  return repo && token ? { repo, token, name: params.get("name") ?? "", account: params.get("account") ?? "" } : null;
}

export const writeLink = (base, { repo, token, name, account }) =>
  `${base}#${new URLSearchParams({ repo, token, ...(name && { name }), ...(account && { account }) })}`;
