import {
  COVER_CACHE_EVICTION_TARGET_RATIO,
  type CoverCacheEntry,
  type CoverStore,
} from "@/application/ports/cover-store";

const byteSize = (entry: CoverCacheEntry) => (entry.status === "ok" ? entry.bytes.byteLength : 0);

/** CoverStore fake with the Postgres adapter's semantics (eviction: least recently accessed first). */
export class InMemoryCoverStore implements CoverStore {
  readonly rows = new Map<string, CoverCacheEntry>();
  readonly touches: { cacheKey: string; at: Date }[] = [];
  readonly evictions: number[] = [];

  async get(cacheKey: string): Promise<CoverCacheEntry | null> {
    return this.rows.get(cacheKey) ?? null;
  }

  async put(entry: CoverCacheEntry): Promise<void> {
    this.rows.set(entry.cacheKey, entry);
  }

  async touch(cacheKey: string, at: Date): Promise<void> {
    this.touches.push({ cacheKey, at });
    const row = this.rows.get(cacheKey);
    if (row) this.rows.set(cacheKey, { ...row, lastAccessAt: at });
  }

  async evictToFit(maxBytes: number): Promise<void> {
    this.evictions.push(maxBytes);
    if (this.totalBytes() <= maxBytes) return;
    const target = Math.floor(maxBytes * COVER_CACHE_EVICTION_TARGET_RATIO);
    const newestFirst = [...this.rows.values()].sort(
      (a, b) => b.lastAccessAt.getTime() - a.lastAccessAt.getTime(),
    );
    let kept = 0;
    for (const entry of newestFirst) {
      kept += byteSize(entry);
      if (kept > target) this.rows.delete(entry.cacheKey);
    }
  }

  totalBytes(): number {
    return [...this.rows.values()].reduce((sum, entry) => sum + byteSize(entry), 0);
  }
}
