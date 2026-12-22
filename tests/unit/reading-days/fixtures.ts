import type {
  ReadingDayChange,
  ReadingDaySyncStore,
} from "@/application/ports/reading-days-repositories";
import { createReadingHistory } from "@/application/reading-days/reading-history";
import {
  addFieldStampActivityDay,
  DEFAULT_ACTIVITY_TIMEZONE,
} from "@/application/shared/activity-days";
import { datedFinishDay } from "@/application/shared/finish-day";
import { newItem, statusesFor, type Item } from "@/domain/item";
import { recordedFinishDate } from "@/domain/item-finish";
import { readingDayId, type ReadingDay } from "@/domain/reading-day";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

/** Fixtures for 026 Jours de lecture (T2602). */

export const PARIS = "Europe/Paris";
export const CREATED = "2026-01-05T10:00:00.000Z";
export const BOOK_ID = "00000000-0000-4000-8000-000000000001";
export const OTHER_BOOK_ID = "00000000-0000-4000-8000-000000000002";

/** Two simulated devices' HLC stamps (`${wallMs}-${counter}-${device}`). */
export const DEVICE_ONE = "11111111-1111-4111-8111-111111111111";
export const DEVICE_TWO = "22222222-2222-4222-8222-222222222222";
export const stampAt = (iso: string, device: string = DEVICE_ONE, counter = 0): string =>
  `${Date.parse(iso)}-${counter}-${device}`;

/** The two other forms old item stamps can take. */
export const ISO_STAMP = "2026-03-15T10:00:00.000Z";
export const DATE_ONLY_STAMP = "2026-04-02";

/** A fixed clock on both sides of midnight in Paris (UTC+1 in December). */
export const BEFORE_MIDNIGHT = "2026-12-16T22:59:59.999Z";
export const AFTER_MIDNIGHT = "2026-12-16T23:00:00.000Z";
export const DAY_BEFORE_MIDNIGHT = "2026-12-16";
export const DAY_AFTER_MIDNIGHT = "2026-12-17";
export const clockAt = (iso: string) => (): number => Date.parse(iso);

export function buildBook(overrides: Partial<Item> = {}): Item {
  const id = overrides.id ?? BOOK_ID;
  return {
    ...newItem({ id, type: "book", title: "Le Comte de Monte-Cristo", createdAt: CREATED }),
    ...overrides,
  };
}

/** Books in every situation the evidence and the query must tell apart, each with its own id. */
export function bookCases(): Record<string, Item> {
  const stamps = {
    status: stampAt("2026-05-01T08:00:00.000Z"),
    pagesRead: stampAt("2026-05-10T20:00:00.000Z", DEVICE_TWO),
  };
  const cases: Record<string, Partial<Item>> = {
    toRead: { status: "to_read", fieldsUpdatedAt: { status: stamps.status } },
    reading: { status: "reading", fieldsUpdatedAt: { status: stamps.status } },
    readingWithPage: { status: "reading", pagesRead: 212, fieldsUpdatedAt: stamps },
    paused: { status: "paused", fieldsUpdatedAt: { status: stamps.status } },
    clearedPage: { status: "paused", pagesRead: null, fieldsUpdatedAt: stamps },
    zeroPage: { status: "reading", pagesRead: 0, fieldsUpdatedAt: stamps },
    finishedKnownDay: {
      status: "read",
      finishedOn: "2026-06-20",
      fieldsUpdatedAt: { ...stamps, read: stamps.status, finishedOn: stamps.status },
    },
    finishedUnknownDay: {
      status: "read",
      finishDateUnknown: true,
      fieldsUpdatedAt: { ...stamps, read: stamps.status },
    },
    finishedUnrecorded: {
      status: "read",
      fieldsUpdatedAt: { status: stamps.status, read: stampAt("2026-04-20T08:00:00.000Z") },
    },
    readAgain: {
      status: "reading",
      fieldsUpdatedAt: { status: stamps.status, read: stampAt("2026-02-01T08:00:00.000Z") },
    },
    isoStamps: {
      status: "reading",
      pagesRead: 30,
      fieldsUpdatedAt: { status: DATE_ONLY_STAMP, pagesRead: ISO_STAMP },
    },
    untouched: { status: "to_read" },
    deleted: {
      status: "reading",
      pagesRead: 12,
      deletedAt: "2026-06-01T08:00:00.000Z",
      fieldsUpdatedAt: stamps,
    },
  };
  return Object.fromEntries(
    Object.entries(cases).map(([name, overrides], index) => [
      name,
      buildBook({
        id: `00000000-0000-4000-8000-${(index + 100).toString(16).padStart(12, "0")}`,
        title: name,
        ...overrides,
      }),
    ]),
  );
}

/** A reading day with its derived id (async: the id is a UUIDv5 over WebCrypto). */
export async function buildReadingDay(overrides: Partial<ReadingDay> = {}): Promise<ReadingDay> {
  const bookId = overrides.bookId ?? BOOK_ID;
  const readOn = overrides.readOn ?? "2026-12-16";
  const createdAt = overrides.createdAt ?? `${readOn}T20:00:00.000Z`;
  return {
    id: await readingDayId(bookId, readOn),
    bookId,
    readOn,
    page: null,
    insightsOnly: false,
    createdAt,
    deletedAt: null,
    fieldsUpdatedAt: { deletedAt: stampAt(createdAt) },
    ...overrides,
  };
}

export const removedReadingDay = (overrides: Partial<ReadingDay> = {}): Promise<ReadingDay> =>
  buildReadingDay({
    deletedAt: "2026-12-16T21:00:00.000Z",
    fieldsUpdatedAt: { deletedAt: stampAt("2026-12-16T21:00:00.000Z") },
    ...overrides,
  });

export const insightsOnlyDay = (overrides: Partial<ReadingDay> = {}): Promise<ReadingDay> =>
  buildReadingDay({ insightsOnly: true, ...overrides });

/**
 * SC-004's reference: a frozen copy of the pre-026 rule, `deriveReadingActivityDays`, which
 * `/books/insights` read until T2639. Never change it.
 */
export function legacyReadingActivityDays(
  items: readonly Item[],
  timeZone: string = DEFAULT_ACTIVITY_TIMEZONE,
): Set<string> {
  const bookStatuses = new Set(statusesFor("book"));
  const days = new Set<string>();
  for (const item of items) {
    if (item.type !== "book" || item.deletedAt != null) continue;
    const recorded = recordedFinishDate(item);
    const answered = recorded !== null && recorded.kind !== "unrecorded";

    const statusAt = item.fieldsUpdatedAt.status;
    if (statusAt && item.status != null && bookStatuses.has(item.status) && !answered) {
      addFieldStampActivityDay(days, statusAt, timeZone);
    }
    const pagesAt = item.fieldsUpdatedAt.pagesRead;
    if (pagesAt) addFieldStampActivityDay(days, pagesAt, timeZone);

    const finished = datedFinishDay(item, timeZone);
    if (finished !== null) days.add(finished);

    const readAt = item.fieldsUpdatedAt.read;
    if (readAt && !answered) addFieldStampActivityDay(days, readAt, timeZone);
  }
  return days;
}

export type MemoryReadingDayStore = ReadingDaySyncStore & {
  readonly rows: Map<string, ReadingDay>;
  readonly queued: Set<string>;
};

/**
 * In-memory reading days with their outbox. Changes apply as in the IndexedDB transaction: each
 * sees what the previous one wrote, all are written or none, and listeners hear once, only when
 * something changed.
 */
export function memoryReadingDayStore(initial: readonly ReadingDay[] = []): MemoryReadingDayStore {
  const rows = new Map(initial.map((row) => [row.id, structuredClone(row)]));
  const queued = new Set<string>();
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const select = (keep: (row: ReadingDay) => boolean, includeDeleted = false): ReadingDay[] =>
    [...rows.values()]
      .filter((row) => (includeDeleted || row.deletedAt === null) && keep(row))
      .map((row) => structuredClone(row));

  return {
    rows,
    queued,
    get: async (id) => structuredClone(rows.get(id)),
    list: async (range, options) =>
      select(
        (row) =>
          range === undefined || (row.readOn >= range.startDate && row.readOn <= range.endDate),
        options?.includeDeleted,
      ),
    listByBook: async (bookId, options) =>
      select((row) => row.bookId === bookId, options?.includeDeleted),
    async write(changes: readonly ReadingDayChange[]) {
      const written = new Map<string, ReadingDay>();
      for (const change of changes) {
        const next = change.apply(structuredClone(written.get(change.id) ?? rows.get(change.id)));
        if (next !== undefined) written.set(change.id, structuredClone(next));
      }
      if (written.size === 0) return;
      for (const [id, row] of written) {
        rows.set(id, row);
        queued.add(id);
      }
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    outbox: async () => [...queued],
    async resolveRemote(id, resolve) {
      const { row, queued: stillQueued } = resolve(structuredClone(rows.get(id)));
      rows.set(row.id, structuredClone(row));
      if (stillQueued) queued.add(row.id);
      else queued.delete(row.id);
      notify();
    },
  };
}

/** The days `/books/insights` shows for books that only have their stamps, on the first opening. */
export async function insightDaysOf(books: readonly Item[]): Promise<Set<string>> {
  const items = new InMemoryItemRepository();
  for (const book of books) await items.put(book, { enqueue: false });
  const history = createReadingHistory({
    items,
    days: memoryReadingDayStore(),
    meta: items.meta,
    now: clockAt("2027-01-01T10:00:00.000Z"),
  });
  await history.prepare();
  return history.insightDays();
}

/** A small seeded generator (mulberry32): property tests replay the same cases. */
export function seededRandom(seed: number) {
  let state = seed;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (max: number): number => Math.floor(next() * max);
  return { next, int, pick: <T>(values: readonly T[]): T => values[int(values.length)] as T };
}
