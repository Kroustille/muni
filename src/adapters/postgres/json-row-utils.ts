import type { Json } from "./db-types";

/** Normalize jsonb / driver quirks so domain zod always sees arrays. */
export function toJsonArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function toUuidArray(value: unknown): string[] {
  return Array.isArray(value) ? (value as string[]) : [];
}

/**
 * Ensure values bound to jsonb columns are plain JSON (avoids pg array coercion).
 * Use it for every jsonb column that can hold an array: node-pg sends a JS array as a
 * PostgreSQL array literal, which jsonb rejects (22P02) — except `[]`, which becomes `{}`
 * and silently stores an empty object.
 */
export function toJsonColumn(value: unknown): Json {
  if (value === undefined || value === null) return null as unknown as Json;
  if (typeof value === "string") return value as unknown as Json;
  // node-pg maps JS arrays to PostgreSQL array types; jsonb needs a JSON string or plain object.
  if (Array.isArray(value)) return JSON.stringify(value) as unknown as Json;
  return JSON.parse(JSON.stringify(value)) as Json;
}
