import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is private and different for each person, so there is nothing to cache.
  cacheComponents: false,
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
