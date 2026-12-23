import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Tailwind 4 runs as a Turbopack loader, so no PostCSS config is needed.
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
