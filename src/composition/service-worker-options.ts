import type { PluginOptions } from "@serwist/next";

import { shellUrl } from "./page-shells";

type ManifestTransform = NonNullable<PluginOptions["manifestTransforms"]>[number];

/** What the worker of one build needs to know about it (023 US3). */
export type ServiceWorkerBuild = {
  /** The build id (`src/composition/build-id.ts`): the revision of every stored page. */
  buildId: string;
  /** The app shell's static pages (`src/composition/static-app-routes.ts`), read at build time. */
  staticRoutes: () => readonly string[];
  /** Its routes with a dynamic segment (`/items/[id]`): one shell each (`page-shells.ts`). */
  dynamicRoutes: () => readonly string[];
};

/**
 * Adds the build's static pages, and one shell per route with a dynamic segment, to the precache
 * manifest (023 US3, D4): the worker stores them on install and opens them without waiting for
 * the network. Their revision is the build id, so a new
 * build always stores its own pages, and the worker removes the previous build's on activate.
 * (`additionalPrecacheEntries` would replace the `public/` files Serwist lists by default.)
 */
export function appShellPagesTransform({
  buildId,
  staticRoutes,
  dynamicRoutes,
}: ServiceWorkerBuild): ManifestTransform {
  return (entries) => {
    const routes = staticRoutes();
    if (routes.length === 0) {
      throw new Error("023: no static page of the app shell found; the worker would store none");
    }
    const listed = new Set(entries.map((entry) => entry.url));
    const pages = [...routes, ...dynamicRoutes().map(shellUrl)]
      .filter((url) => !listed.has(url))
      .map((url) => ({ url, revision: buildId, size: 0 }));
    return { manifest: [...entries, ...pages], warnings: [] };
  };
}

/**
 * `@serwist/next` options (`next.config.ts`).
 *
 * `reloadOnOnline` is off: Serwist's default reloads every open page when the browser comes
 * back online. Muni is offline-first (the UI reads IndexedDB, sync resumes by itself on
 * « online »), so that reload brought nothing and dropped whatever was on screen: a souvenir
 * being typed in an open sheet, a workout in progress, a navigation the person had just started.
 */
export function serviceWorkerOptions(build: ServiceWorkerBuild) {
  return {
    swSrc: "src/app/sw.ts",
    swDest: "public/sw.js",
    reloadOnOnline: false,
    manifestTransforms: [appShellPagesTransform(build)],
  } satisfies PluginOptions;
}
