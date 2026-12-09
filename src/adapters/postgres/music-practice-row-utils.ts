import type { Json } from "./db-types";

export { toJsonArray, toJsonColumn, toUuidArray } from "./json-row-utils";

export function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
