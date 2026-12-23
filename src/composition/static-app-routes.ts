import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * The app shell's pages (023 US3, D4), read from the file system when the service worker is
 * built. The worker stores them on install so they open without waiting for the network:
 * - the static ones as they are: `next build` prerenders them, the same for every account;
 * - one « shell » per route with a dynamic segment (`page-shells.ts`, 2026-12-23).
 * The prerender manifest does not exist yet when the worker is bundled, hence the file system.
 */

/** The route group of the signed-in app (`src/app/(app)`). */
export const APP_SHELL_GROUP = "(app)";

const PAGE_FILE = /^page\.(tsx|ts|jsx|js)$/;
const LAYOUT_FILE = /^layout\.(tsx|ts|jsx|js)$/;

/** `(group)` folders shape the tree but not the URL. */
const isRouteGroup = (segment: string) => segment.startsWith("(") && segment.endsWith(")");
/** `[id]`, `[...all]`, `[[...all]]`: one page per value. */
const isDynamic = (segment: string) => segment.startsWith("[");
/** `[id]`: exactly one segment of the URL. */
const isOneSegment = (segment: string) => /^\[[^[\].]+\]$/.test(segment);
/** `_folder` is private (not routable), `@slot` a parallel route. */
const isNotRoutable = (segment: string) => segment.startsWith("_") || segment.startsWith("@");

export type AppPage = {
  /** The URL, or its pattern (`/items/[id]`). */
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

/** Every page under `appDir/(app)`, sorted by route. */
function listAppPages(appDir: string): AppPage[] {
  const shell = join(appDir, APP_SHELL_GROUP);
  if (!existsSync(shell)) return [];
  const pages: AppPage[] = [];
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
      if (!statSync(full).isDirectory() || isNotRoutable(entry)) continue;
      walk(full, isRouteGroup(entry) ? segments : [...segments, entry], above);
    }
  };

  walk(shell, [], rootLayouts);
  return pages.sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0));
}

const dynamicSegments = ({ route }: AppPage) => route.split("/").filter(isDynamic);

/** The static pages under `appDir/(app)`, sorted by route. */
export function listStaticAppPages(appDir: string): AppPage[] {
  return listAppPages(appDir).filter((page) => dynamicSegments(page).length === 0);
}

/** The routes of `listStaticAppPages`: the pages the service worker stores as they are. */
export function listStaticAppRoutes(appDir: string): string[] {
  return listStaticAppPages(appDir).map((page) => page.route);
}

/**
 * The pages under `appDir/(app)` with a dynamic segment, sorted by route: the service worker
 * stores one shell for each. A shell has one id to replace, so any other shape fails the build
 * rather than ship a page that never opens offline.
 */
export function listDynamicAppPages(appDir: string): AppPage[] {
  const pages = listAppPages(appDir).filter((page) => dynamicSegments(page).length > 0);
  for (const page of pages) {
    const segments = dynamicSegments(page);
    if (segments.length !== 1 || !isOneSegment(segments[0])) {
      throw new Error(
        `023: ${page.route} can't open offline: a stored shell has exactly one [id] (page-shells.ts)`,
      );
    }
  }
  return pages;
}

/** The routes of `listDynamicAppPages` (`/items/[id]`). */
export function listDynamicAppRoutes(appDir: string): string[] {
  return listDynamicAppPages(appDir).map((page) => page.route);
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

/**
 * Why the document of a page with a dynamic segment could differ by more than its id, so that one
 * shell could not stand for them all: it renders on the server, or it takes its query from there
 * (the shell is asked for without one) rather than from `useSearchParams()`.
 */
export function shellObstaclesIn(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return [
    ...(/^\s*["']use client["']/.test(code) ? [] : ['no "use client"']),
    ...(/\bsearchParams\b/.test(code) ? ["searchParams"] : []),
  ];
}
