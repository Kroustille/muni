/**
 * Tolerant readers (019 research R13, 022 research R17). A row pulled from a later server may
 * carry top-level fields this version does not know. They are dropped on read, and so are their
 * stamps: a device never claims, on its next push, a stamp for a field it does not hold, so the
 * server keeps its own value of that field.
 */
export function knownFieldStamps(
  stamps: Record<string, string>,
  knownFields: ReadonlySet<string>,
): Record<string, string> {
  return Object.fromEntries(Object.entries(stamps).filter(([field]) => knownFields.has(field)));
}

/**
 * The entries of a pulled row whose key this version knows (024 release 1): a key a later version
 * added is dropped before the strict schema reads the row.
 */
export function knownKeys<T>(
  row: Record<string, T>,
  knownFields: ReadonlySet<string>,
): Record<string, T> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => knownFields.has(key)));
}
