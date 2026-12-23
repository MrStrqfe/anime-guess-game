import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Tailwind 4 runs as a Turbopack loader, so no PostCSS config is needed.
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  // The local development database loads its own files, so it can't be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
