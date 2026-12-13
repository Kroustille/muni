import type { NamedEntity } from "@/domain/named-entity";

/**
 * A reference to a merged person or place shows its survivor (FR-015): follow `mergedIntoId`,
 * at most 5 hops. Two offline devices merging A into B and B into A make a cycle; every device
 * then picks its smallest id, so they all agree (data-model § Merge and repair).
 */
export const MAX_MERGE_HOPS = 5;

type Pointer = Pick<NamedEntity, "id" | "mergedIntoId">;

export function canonicalId(id: string, byId: ReadonlyMap<string, Pointer>): string {
  const visited: string[] = [id];
  let current = id;
  for (let hop = 0; hop < MAX_MERGE_HOPS; hop++) {
    const next = byId.get(current)?.mergedIntoId ?? null;
    if (next === null) return current;
    const loop = visited.indexOf(next);
    if (loop !== -1) return [...visited.slice(loop)].sort()[0]!;
    visited.push(next);
    current = next;
  }
  return current;
}

/** The survivor of every id, over one snapshot of the rows (tombstones included). */
export function mergedResolution(rows: readonly Pointer[]): (id: string) => string {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return (id) => canonicalId(id, byId);
}
