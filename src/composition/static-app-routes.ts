import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * The app shell's static pages (023 US3, D4), read from the file system when the service worker
 * is built: `next build` prerenders them, the same for every account, and the worker stores them
 * on install so they open without waiting for the network. The prerender manifest does not exist
 * yet when the worker is bundled, hence the file system.
 */

/** The route group of the signed-in app (`src/app/(app)`). */
export const APP_SHELL_GROUP = "(app)";

const PAGE_FILE = /^page\.(tsx|ts|jsx|js)$/;
const LAYOUT_FILE = /^layout\.(tsx|ts|jsx|js)$/;

/** `(group)` folders shape the tree but not the URL. */
const isRouteGroup = (segment: string) => segment.startsWith("(") && segment.endsWith(")");
/** `[id]`, `[...all]`, `[[...all]]`: one page per value, never stored in advance. */
const isDynamic = (segment: string) => segment.startsWith("[");
/** `_folder` is private (not routable), `@slot` a parallel route. */
const isNotRoutable = (segment: string) => segment.startsWith("_") || segment.startsWith("@");

export type StaticAppPage = {
  route: string;
  /** The page file. */
  file: string;
  /** Every layout from the app root down to the page, then the page itself. */
  files: string[];
};

function fileMatching(dir: string, pattern: RegExp): string | null {
  const name = readdirSync(dir).find((entry) => pattern.test(entry));
  return name === undefined ? null : join(dir, name);
}

/** The static pages under `appDir/(app)`, sorted by route. */
export function listStaticAppPages(appDir: string): StaticAppPage[] {
  const shell = join(appDir, APP_SHELL_GROUP);
  if (!existsSync(shell)) return [];
  const pages: StaticAppPage[] = [];
  const rootLayouts = [fileMatching(appDir, LAYOUT_FILE)].filter((f): f is string => f !== null);

  const walk = (dir: string, segments: string[], layouts: string[]) => {
    const layout = fileMatching(dir, LAYOUT_FILE);
    const above = layout === null ? layouts : [...layouts, layout];
    const page = fileMatching(dir, PAGE_FILE);
    if (page !== null) {
      pages.push({ route: `/${segments.join("/")}`, file: page, files: [...above, page] });
    }
    for (const entry of readdirSync(dir).sort()) {
      const full = join(dir, entry);
      if (!statSync(full).isDirectory() || isDynamic(entry) || isNotRoutable(entry)) continue;
      walk(full, isRouteGroup(entry) ? segments : [...segments, entry], above);
    }
  };

  walk(shell, [], rootLayouts);
  return pages.sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0));
}

/** The routes of `listStaticAppPages`: what the service worker stores on install. */
export function listStaticAppRoutes(appDir: string): string[] {
  return listStaticAppPages(appDir).map((page) => page.route);
}

const REQUEST_TIME_APIS: readonly (readonly [string, RegExp])[] = [
  ["cookies()", /\bcookies\s*\(/],
  ["headers()", /\bheaders\s*\(/],
  ["draftMode()", /\bdraftMode\s*\(/],
  ["connection()", /\bconnection\s*\(/],
  ["searchParams", /\bsearchParams\b/],
  ["dynamic = force-dynamic", /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/],
];

/**
 * Server APIs in a page or layout source that make its HTML depend on the request (cookies,
 * headers, the query): such a page differs per account and must not be stored. Client
 * components (`"use client"`) run them in the browser only, so they never count.
 */
export function requestTimeApisIn(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  if (/^\s*["']use client["']/.test(code)) return [];
  return REQUEST_TIME_APIS.filter(([, pattern]) => pattern.test(code)).map(([name]) => name);
}
