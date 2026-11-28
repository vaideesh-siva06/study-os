import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  output: "standalone", // minimal self-contained server in .next/standalone (used by the Dockerfile)
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // kokoro-js (browser-only TTS) drags native onnxruntime-node into the server bundle, which Workers can't load. Real package for the browser, empty stub on the server.
    resolveAlias: { "kokoro-js": { browser: "kokoro-js", default: "./lib/empty-module.ts" } },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
