import { COVER_CLIENT_CACHE_NAME } from "@/domain/cover-key";

/**
 * Deletes the service-worker covers cache (`muni-covers`) on sign-out (FR-039). Best effort:
 * Cache Storage may be missing (old browser, private mode) and must never block sign-out.
 */
export async function deleteCoverCache(): Promise<void> {
  try {
    if (typeof caches === "undefined") return;
    await caches.delete(COVER_CLIENT_CACHE_NAME);
  } catch {
    // Nothing to clear, or storage unavailable.
  }
}
