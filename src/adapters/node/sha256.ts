import { createHash } from "node:crypto";

/** SHA-256 hex digest of raw bytes (cover ETags). */
export function createSha256Hex(): (bytes: Uint8Array) => string {
  return (bytes) => createHash("sha256").update(bytes).digest("hex");
}
