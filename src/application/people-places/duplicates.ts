import { entityNameKey } from "@/domain/entity-name-key";

/**
 * « Doublon possible » (017 FR-016): live people (or places) whose names are equal ignoring
 * case, accents and spaces. Maps each flagged id to its twins, in list order; the list row
 * offers « Fusionner » with them.
 */
export function possibleDuplicates(
  rows: readonly { id: string; name: string; deletedAt: string | null }[],
): Map<string, string[]> {
  const byKey = new Map<string, string[]>();
  for (const row of rows) {
    if (row.deletedAt !== null) continue;
    const key = entityNameKey(row.name);
    if (key === "") continue;
    byKey.set(key, [...(byKey.get(key) ?? []), row.id]);
  }
  const twins = new Map<string, string[]>();
  for (const ids of byKey.values()) {
    if (ids.length < 2) continue;
    for (const id of ids)
      twins.set(
        id,
        ids.filter((other) => other !== id),
      );
  }
  return twins;
}
