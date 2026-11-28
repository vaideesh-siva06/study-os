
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
      // Firestore's Node build (gRPC + protobufjs) calls Function() at import, which Workers forbids ("EvalError: Code generation
      // from strings disallowed"). Use its browser build everywhere; Firestore is only ever used in the browser here.
      "firebase/firestore": "./node_modules/@firebase/firestore/dist/index.esm.js",
      "@firebase/firestore": "./node_modules/@firebase/firestore/dist/index.esm.js",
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
