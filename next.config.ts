import { join } from "node:path";
import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

import { BUILD_HEADER, BUILD_ID_ENV, resolveBuildId } from "./src/composition/build-id";
import { securityHeaders, shareSecurityHeaders } from "./src/composition/security-headers";
import { serviceWorkerOptions } from "./src/composition/service-worker-options";
import { listDynamicAppRoutes, listStaticAppRoutes } from "./src/composition/static-app-routes";

/**
 * 023: one id for this build (the commit CI tested, else a random one), written back to the
 * environment so every process the build starts reads the same value.
 */
const buildId = resolveBuildId(process.env);
process.env[BUILD_ID_ENV] = buildId;

const withSerwist = withSerwistInit(
  serviceWorkerOptions({
    buildId,
    staticRoutes: () => listStaticAppRoutes(join(process.cwd(), "src/app")),
    dynamicRoutes: () => listDynamicAppRoutes(join(process.cwd(), "src/app")),
  }),
);

const nextConfig: NextConfig = {
  // Serwist injects webpack config; Next 16 defaults to Turbopack for `next build`.
  turbopack: {},
  output: "standalone",
  poweredByHeader: false,
  // CI's `build` job only (the e2e build): the `docker` job type-checks the same commit during the
  // image's own build, and `publish` waits for it. Everywhere else a type error fails the build.
  typescript: { ignoreBuildErrors: process.env.MUNI_SKIP_BUILD_TYPECHECK === "1" },
  // Next's build id, the revision of the pages the worker stores and its page cache names.
  generateBuildId: async () => buildId,
  // Inlined in the bundles, the service worker's included (`process.env.MUNI_BUILD_ID`).
  env: { [BUILD_ID_ENV]: buildId },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({ dev: process.env.NODE_ENV === "development" }),
      },
      // 023: the worker stores a page or an RSC payload only when it comes from its own build.
      { source: "/:path*", headers: [{ key: BUILD_HEADER, value: buildId }] },
      // 018 share links: listed after the global entry, so their values win for the same keys
      // (the route handlers set the very same ones).
      { source: "/envies/:path*", headers: shareSecurityHeaders("page") },
      { source: "/envies/:token/cover", headers: shareSecurityHeaders("image") },
    ];
  },
};

export default withSerwist(nextConfig);
