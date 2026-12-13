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
