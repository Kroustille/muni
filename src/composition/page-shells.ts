/**
 * The page of a route with a dynamic segment, stored once for every id (023 FR-007, 2026-12-23).
 *
 * `/items/[id]` and its like are client pages that read their id in the browser and draw from
 * IndexedDB, so the server's documents for two ids differ by the id alone. The service worker
 * stores one of them on install, the « shell », asked for with `SHELL_ID`, and answers any id of
 * the route with it, `SHELL_ID` replaced: a page this device never opened opens offline.
 *
 * No Node import: the build (`service-worker-options.ts`) and the worker both read this file.
 */

/** The id shells are asked for with. A valid UUID (the length of real ids) nothing ever has. */
export const SHELL_ID = "00000000-0000-4000-8000-000000000000";

/**
 * The ids a shell takes: Muni's UUIDs and the exercise catalogue's slugs. The id comes from the
 * address and is written into HTML and scripts, so nothing that could end a string, open a tag or
 * be an escape gets in (`<`, quotes, `\`, `%`, `$`, `&`, white space). Any other id is left to
 * the server, which escapes it.
 */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

const DYNAMIC_SEGMENT = /\[[^[\]]+\]/;

/** `/items/[id]` → the address its shell is asked for and stored under. */
export function shellUrl(route: string): string {
  return route.replace(DYNAMIC_SEGMENT, SHELL_ID);
}

/** Whether a precached path is a shell. */
export function isShellUrl(pathname: string): boolean {
  return pathname.split("/").includes(SHELL_ID);
}

/**
 * The shell among `shells` that answers `pathname` (as in the address, still encoded), and the id
 * to put in it. Nothing when no route has this shape, when two could, or when the id isn't plain.
 */
export function shellFor(
  pathname: string,
  shells: readonly string[],
): { url: string; id: string } | null {
  const segments = pathname.split("/");
  const matches = shells.flatMap((url) => {
    const pattern = url.split("/");
    const at = pattern.indexOf(SHELL_ID);
    const id = segments[at];
    if (pattern.length !== segments.length || id === undefined || !SAFE_ID.test(id)) return [];
    return pattern.every((part, i) => i === at || part === segments[i]) ? [{ url, id }] : [];
  });
  return matches.length === 1 ? matches[0] : null;
}

/** Headers about the body as the server sent it: the filled page has another one. */
const BODY_HEADERS = ["content-encoding", "content-length", "transfer-encoding"] as const;

/** The page of `id`, from its route's stored shell; nothing when either can't be used. */
export async function fillShell(shell: Response, id: string): Promise<Response | undefined> {
  if (shell.status !== 200 || !SAFE_ID.test(id)) return undefined;
  const html = await shell.text();
  if (!html.includes(SHELL_ID)) return undefined;
  const headers = new Headers(shell.headers);
  for (const name of BODY_HEADERS) headers.delete(name);
  return new Response(html.split(SHELL_ID).join(id), { status: 200, headers });
}
