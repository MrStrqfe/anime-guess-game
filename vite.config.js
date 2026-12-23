import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// This branch only serves the "AniBlur has moved" page (index.html). The game
// lives on the nextjs branch; the old game's code is kept here but not built.
export default defineConfig({
  base: "./",
  plugins: [
    // Keep the service worker: returning players' browsers still run the old
    // game from their saved copy, and only a new worker replaces it.
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      manifest: false,
      workbox: {
        globPatterns: ["index.html", "images/AniBlur.avif"],
        importScripts: ["refresh-old-pages.js"],
      },
    }),
  ],
});
