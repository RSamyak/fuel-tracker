// Keeps the app's own files, so it opens without a signal.  The network wins whenever it answers, so there
// is no list of files to keep and no version to bump.
const CACHE = `lekha:${registration.scope}`;
const ours = (url) => new URL(url).origin === location.origin;

addEventListener("install", () => skipWaiting());
addEventListener("activate", (event) => event.waitUntil(clients.claim()));

// The page sends what it loaded before this worker was in charge.
addEventListener("message", (event) =>
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(event.data.filter(ours).map((url) => cache.add(url).catch(() => {}))))));

addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !ours(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request, { cache: "no-cache", signal: AbortSignal.timeout(4000) });
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      return (await cache.match(request, { ignoreSearch: true })) ?? Response.error();
    }
  })());
});
