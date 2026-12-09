/**
 * Upstream cover image rules (016 US5, contracts/covers-api.md § Upstream fetching rules):
 * accepted image types by magic bytes, size cap and the hosts the server may talk to.
 */

export type CoverImageType = "image/jpeg" | "image/png" | "image/webp";

/** Largest upstream body accepted (images and JSON lookups); the stream is aborted beyond. */
export const MAX_COVER_IMAGE_BYTES = 2 * 1024 * 1024;

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

/**
 * The image type read from the first bytes, whatever the upstream `Content-Type` says.
 * Only JPEG, PNG and WebP are accepted: SVG (scriptable), GIF and anything else give null.
 */
export function sniffCoverImageType(bytes: Uint8Array): CoverImageType | null {
  if (startsWith(bytes, JPEG)) return "image/jpeg";
  if (startsWith(bytes, PNG)) return "image/png";
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) return "image/webp";
  return null;
}

/** True when the bytes are an accepted image within the size cap. */
export function isAcceptedCoverImage(bytes: Uint8Array): boolean {
  return (
    bytes.length > 0 && bytes.length <= MAX_COVER_IMAGE_BYTES && sniffCoverImageType(bytes) !== null
  );
}

function hostMatches(hostname: string, exact: readonly string[], suffixes: readonly string[]) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return exact.includes(host) || suffixes.some((suffix) => host.endsWith(`.${suffix}`));
}

/** Open Library JSON, cover images and their archive.org redirects. */
export function isOpenLibraryCoverHost(hostname: string): boolean {
  return hostMatches(
    hostname,
    ["covers.openlibrary.org", "openlibrary.org", "archive.org"],
    ["archive.org"],
  );
}

/**
 * Wikidata API and Commons files. `Special:FilePath` thumbnails now redirect to
 * `thumb.wikimedia.org` (2026); `upload.wikimedia.org` serves the originals.
 */
export function isWikimediaCoverHost(hostname: string): boolean {
  return hostMatches(
    hostname,
    ["www.wikidata.org", "commons.wikimedia.org", "upload.wikimedia.org", "thumb.wikimedia.org"],
    [],
  );
}

/** The full upstream allowlist: a redirect anywhere else aborts the fetch. */
export function isAllowedCoverHost(hostname: string): boolean {
  return isOpenLibraryCoverHost(hostname) || isWikimediaCoverHost(hostname);
}
