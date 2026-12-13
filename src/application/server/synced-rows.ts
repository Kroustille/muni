import { SyncValidationError, type RowError } from "./sync-service";

/** Push helpers shared by the per-domain sync services (020 code projects, 017 people-places). */

export type SafeParser<T> = {
  safeParse(
    value: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
};

/** Parses every row; one bad row (or a `user_id` key) rejects the whole batch. */
export function validateRows<T>(rows: unknown[], label: string, schema: SafeParser<T>): T[] {
  const errors: RowError[] = [];
  const valid: T[] = [];
  rows.forEach((row, index) => {
    if (row === null || typeof row !== "object") {
      errors.push({ index, message: `invalid ${label}` });
      return;
    }
    const record = row as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : undefined;
    if (Object.prototype.hasOwnProperty.call(record, "user_id")) {
      errors.push({ index, id, message: "user_id must not be present" });
      return;
    }
    const parsed = schema.safeParse(row);
    if (!parsed.success) {
      const message = parsed.error.issues.map((issue) => issue.message).join("; ");
      errors.push({ index, id, message: message || `invalid ${label}` });
      return;
    }
    valid.push(parsed.data);
  });
  if (errors.length > 0) throw new SyncValidationError(errors);
  return valid;
}

function withoutServerStamp<W extends { server_updated_at?: string | null }>(row: W) {
  const { server_updated_at: _stamp, ...rest } = row;
  void _stamp;
  return JSON.stringify(rest);
}

/**
 * The row to store: the incoming one when new, the stored one when nothing changed (it keeps its
 * stamp, so pulls do not resend it), else the per-field merge with a fresh stamp.
 */
export function resolveRow<W extends { server_updated_at?: string | null }>(
  incoming: W,
  existing: W | undefined,
  merge: (local: W, remote: W) => W,
  stamp: () => string,
): W {
  if (existing === undefined) return { ...incoming, server_updated_at: stamp() };
  if (withoutServerStamp(incoming) === withoutServerStamp(existing)) return existing;
  return { ...merge(incoming, existing), server_updated_at: stamp() };
}

/**
 * Strictly increasing ISO stamps: rows of one batch never share a pull cursor value, so a page
 * boundary can never fall between two rows stamped alike (the cursor compares with `>`).
 */
export function createServerStamps(now: () => Date): () => string {
  let lastStampMs = 0;
  return () => {
    lastStampMs = Math.max(now().getTime(), lastStampMs + 1);
    return new Date(lastStampMs).toISOString();
  };
}
