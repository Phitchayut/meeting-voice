import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  devIndicators: false,
  // the Docker image sets NEXT_OUTPUT=standalone (small image, runs with `node server.js`); local runs are unchanged
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // every screen talks to the local API from the browser, so no prerender cache is needed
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
