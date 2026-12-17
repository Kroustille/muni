/**
 * The id of one build of Muni (023 US3, FR-008). One value names the build everywhere: Next's
 * build id (`generateBuildId`), the revision of every page the service worker stores, the
 * worker's page cache names and the `x-muni-build` header on every answer. Identical within one
 * build, different between builds, so a stored page always matches the code it loads.
 *
 * No Node import: the service worker bundle reads the header name from here.
 */

/** Given to the build: the image's build argument (CI passes the commit it tested). */
export const BUILD_ID_ENV = "MUNI_BUILD_ID";

/** On every answer of the server: the service worker only stores pages of its own build. */
export const BUILD_HEADER = "x-muni-build";

/** Safe in a cache name, a URL and a file name (`.next/BUILD_ID`). */
const VALID_BUILD_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

type Env = Readonly<Record<string, string | undefined>>;

/** The id given to the build, else the commit CI builds, else a new random id. */
export function resolveBuildId(env: Env, newId: () => string = () => crypto.randomUUID()): string {
  for (const key of [BUILD_ID_ENV, "GITHUB_SHA"]) {
    const value = env[key]?.trim();
    if (!value) continue;
    if (!VALID_BUILD_ID.test(value)) throw new Error(`${key} is not a valid build id: "${value}"`);
    return value;
  }
  return newId();
}
