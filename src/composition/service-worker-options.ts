import type { PluginOptions } from "@serwist/next";

/**
 * `@serwist/next` options (`next.config.ts`).
 *
 * `reloadOnOnline` is off: Serwist's default reloads every open page when the browser comes
 * back online. Muni is offline-first (the UI reads IndexedDB, sync resumes by itself on
 * « online »), so that reload brought nothing and dropped whatever was on screen: a souvenir
 * being typed in an open sheet, a workout in progress, a navigation the person had just started.
 */
export const serviceWorkerOptions = {
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  reloadOnOnline: false,
} satisfies PluginOptions;
