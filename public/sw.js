// Removes the old version of the game from browsers that still have it.
//
// The old site installed a service worker that keeps showing its saved copy.
// Browsers look for a newer one at this address, so this one takes its place,
// deletes the saved copies, removes itself and reloads the page once. The new
// site never installs a service worker, so nobody else runs this. Keep the
// file: people can come back after a long time.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      for (const name of await caches.keys()) await caches.delete(name);
      await self.registration.unregister();
      const pages = await self.clients.matchAll({ type: "window" });
      // Not awaited: a page can't load until this worker has finished activating.
      for (const page of pages) page.navigate(page.url).catch(() => {});
    })()
  );
});
