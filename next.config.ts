import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Keep the title and description in the first HTML head. Streamed metadata
  // lands in the body, which Lighthouse does not count as a meta description.
  htmlLimitedBots: /.*/,
  async redirects() {
    return [
      // Short link used in outreach and posts for the weekly State of x402 report.
      {
        source: '/state-of-x402',
        destination: '/reports/state-of-x402-2026-w53',
        permanent: false,
      },
    ];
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
