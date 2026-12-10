import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

import { securityHeaders } from "./src/composition/security-headers";

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
});

const nextConfig: NextConfig = {
  // Serwist injects webpack config; Next 16 defaults to Turbopack for `next build`.
  turbopack: {},
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({ dev: process.env.NODE_ENV === "development" }),
      },
    ];
  },
};

export default withSerwist(nextConfig);
