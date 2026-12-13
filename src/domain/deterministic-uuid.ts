/**
 * RFC 4122 version-5 (SHA-1, name-based) UUIDs via WebCrypto, available in
 * browsers and Node ≥ 20. Used so the same auto achievement earned offline on
 * two devices gets the same id and merges on sync (015 research R7).
 */

/** Fixed namespace for Muni memories & progression (015). Never change. */
export const MEMORIES_NAMESPACE = "6d0f6f2a-3c1e-4b8a-9f5e-1e2a4c015015";

/**
 * Fixed namespace for people and places made from legacy text (017 research R7): every device
 * derives the same id from the same name. Never change.
 */
export const PEOPLE_PLACES_NAMESPACE = "0e17a1e5-7e0b-4c1a-9e17-017017017017";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidToBytes(uuid: string): Uint8Array {
  if (!UUID_RE.test(uuid)) throw new Error(`Invalid namespace UUID: "${uuid}"`);
  const hex = uuid.replace(/-/g, "");
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function bytesToUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export async function deterministicUuid(namespace: string, name: string): Promise<string> {
  const ns = uuidToBytes(namespace);
  const nameBytes = new TextEncoder().encode(name);
  const input = new Uint8Array(ns.length + nameBytes.length);
  input.set(ns);
  input.set(nameBytes, ns.length);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", input));
  const bytes = digest.slice(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // RFC 4122 variant
  return bytesToUuid(bytes);
}
