import { compareHlc } from "./clock";
import { hasFieldsNewerThan } from "./fitness/merge-lww";
import { itemWireSchema, type ItemWire } from "./item";

/** Wire keys that identify the row or carry sync metadata: they are never edited, so never merged. */
const NOT_SYNCED_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "type",
  "created_at",
  "fields_updated_at",
  "server_updated_at",
] satisfies (keyof ItemWire)[]);

/**
 * Every synced item field, read from the wire schema in `item.ts`, the single list of item
 * fields: a field added there is merged by its own stamp without any change here.
 */
const MERGED_FIELDS = (Object.keys(itemWireSchema.shape) as (keyof ItemWire)[]).filter(
  (field) => !NOT_SYNCED_FIELDS.has(field),
);

/**
 * Fields that only ever grow, merged as the union of both sides: two devices adding an entry at
 * the same time both keep it, where the later whole value would drop the other's. A recipe's
 * cooked dates are one: a cook is only ever added (`recordRecipeCooked`), never removed, so the
 * union loses nothing and brings nothing back. Lists a person removes from (tags, genres, cast,
 * episode progress) stay last-writer-wins on the whole value, since a union would resurrect
 * what was removed.
 */
const GROW_ONLY_FIELDS: ReadonlySet<keyof ItemWire> = new Set(["cooked_dates"]);

/**
 * True when the local copy holds a change the server copy `remote` lacks, so it must stay queued:
 * a field stamped later or only here, or an entry of a grow-only field `remote` does not have.
 * The last case is a cook made here while another device's later cook reached the server: its
 * stamp is older, yet the server does not hold it.
 */
export function holdsUnsyncedChanges(local: ItemWire, remote: ItemWire): boolean {
  if (hasFieldsNewerThan(local, remote)) return true;
  return [...GROW_ONLY_FIELDS].some((field) => {
    const mine: unknown = local[field];
    const theirs: unknown = remote[field];
    const held = new Set(Array.isArray(theirs) ? theirs : []);
    return Array.isArray(mine) && mine.some((entry) => !held.has(entry));
  });
}

function compareValues(a: unknown, b: unknown): number {
  const x = JSON.stringify(a);
  const y = JSON.stringify(b);
  if (x === y) return 0;
  return x < y ? -1 : 1;
}

function laterNonNull(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a >= b ? a : b;
}

function laterStamp(a: string | undefined, b: string | undefined): string | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return compareHlc(a, b) >= 0 ? a : b;
}

/** Both sides' entries, sorted so that the result does not depend on the merge order. */
function union(a: unknown, b: unknown): unknown {
  const entries = new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]);
  return entries.size === 0 ? null : [...entries].sort();
}

type Resolved = { value: unknown; stamp: string | undefined };

/** Last writer wins: the later stamp, then a stamped side, then the greater value. */
function lastWriterWins(local: ItemWire, remote: ItemWire, field: keyof ItemWire): Resolved {
  const l = local.fields_updated_at[field];
  const r = remote.fields_updated_at[field];
  let remoteWins: boolean;
  if (l !== undefined && r !== undefined) {
    const order = compareHlc(l, r);
    remoteWins = order !== 0 ? order < 0 : compareValues(local[field], remote[field]) < 0;
  } else if (l === undefined && r === undefined) {
    remoteWins = compareValues(local[field], remote[field]) < 0;
  } else {
    remoteWins = l === undefined;
  }
  return remoteWins ? { value: remote[field], stamp: r } : { value: local[field], stamp: l };
}

function growOnly(local: ItemWire, remote: ItemWire, field: keyof ItemWire): Resolved {
  const stamp = laterStamp(local.fields_updated_at[field], remote.fields_updated_at[field]);
  if (compareValues(local[field], remote[field]) === 0) return { value: local[field], stamp };
  return { value: union(local[field], remote[field]), stamp };
}

/**
 * Merges two copies of an item field by field: each synced field takes the value of the device
 * that changed it last (its `fields_updated_at` stamp), grow-only fields keep both sides'
 * entries. Commutative, idempotent and pure; the server and every device converge on it.
 */
export function merge(local: ItemWire, remote: ItemWire): ItemWire {
  const result = structuredClone(local) as Record<string, unknown>;
  const timestamps: Record<string, string> = {};

  for (const field of MERGED_FIELDS) {
    const { value, stamp } = GROW_ONLY_FIELDS.has(field)
      ? growOnly(local, remote, field)
      : lastWriterWins(local, remote, field);
    if (value === undefined) delete result[field];
    else result[field] = structuredClone(value);
    if (stamp !== undefined) timestamps[field] = stamp;
  }

  // Stamps of activity moments that are not fields (a book read, a film watched) keep the latest.
  for (const [key, value] of [
    ...Object.entries(local.fields_updated_at),
    ...Object.entries(remote.fields_updated_at),
  ]) {
    if (!(MERGED_FIELDS as readonly string[]).includes(key)) {
      const current = timestamps[key];
      if (current === undefined || compareHlc(value, current) > 0) timestamps[key] = value;
    }
  }

  result.fields_updated_at = timestamps;
  result.server_updated_at = laterNonNull(local.server_updated_at, remote.server_updated_at);
  return result as ItemWire;
}
