import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is private and different for each person, so there is nothing to cache.
  cacheComponents: false,
  experimental: {
    // The normal limit is 1 MB. A CV can have 4 MB (see cv-limits.ts), plus the rest of the form.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
