// Part of the service worker (see vite.config.js). Returning players first get
// the old game from their browser's saved copy. When this version replaces it,
// refresh their page once so they see that the site has moved.
let replacesOldVersion = false;

self.addEventListener("install", () => {
  replacesOldVersion = Boolean(self.registration.active);
});

self.addEventListener("activate", (event) => {
  if (!replacesOldVersion) return;
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      const pages = await self.clients.matchAll({ type: "window" });
      // Not awaited: a page can't load until this worker has finished activating.
      for (const page of pages) page.navigate(page.url).catch(() => {});
    })()
  );
});
