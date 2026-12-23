import type { Item } from "@/domain/item";
import { withQuantityAsRead } from "@/domain/shopping/item-quantity";

import type { OwnerKind } from "./types";

/**
 * A stored row with the values its page shows: a shopping line written before 025 keeps its number,
 * unit and précision in one text.
 */
export function rowAsRead<Row extends object>(kind: OwnerKind, row: Row): Row {
  return kind === "item" ? (withQuantityAsRead(row as unknown as Item) as unknown as Row) : row;
}
