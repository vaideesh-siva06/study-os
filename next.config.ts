
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  output: "standalone",
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: {
    resolveAlias: {
      "kokoro-js": {
        browser: "kokoro-js",
        default: "./lib/empty-module.ts",
      },
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
