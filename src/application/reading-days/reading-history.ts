import type { ItemRepository, MetaStore } from "@/application/ports/item-repository";
import type { ReadingDayStore } from "@/application/ports/reading-days-repositories";
import { DEFAULT_ACTIVITY_TIMEZONE, toLocalDateKey } from "@/application/shared/activity-days";
import { datedFinishDay } from "@/application/shared/finish-day";
import type { Item } from "@/domain/item";
import { keepDay } from "./reading-day-changes";
import {
  evidenceUpTo,
  pageEvidence,
  statusEvidence,
  type ReadingEvidence,
} from "./reading-evidence";

/**
 * The reading days from before 026, and those an older build still tells (FR-020 to FR-022, plan
 * § Order of things). A book's stamps only hold its last changes, so their days are kept as rows
 * before a later change erases them.
 */
export type ReadingHistory = {
  /**
   * Notes this device's first opening of 026 and what the statuses tell at that moment, once.
   * Awaited before any use case is handed out. Never rejects: `keep` tries again.
   */
  prepare(): Promise<void>;
  /**
   * Keeps the evidence no row holds yet: pages at once, statuses once the account's start date is
   * known (D7). Joins a pass in progress and never rejects: the next one tries again.
   */
  keep(): Promise<void>;
  /** The days `/books/insights` shows: rows, finish days, and the evidence not kept yet. */
  insightDays(): Promise<Set<string>>;
};

const dayKeyOf = ({ bookId, readOn }: { bookId: string; readOn: string }): string =>
  `${bookId}:${readOn}`;

const evidenceKeyOf = (evidence: ReadingEvidence): string =>
  `${dayKeyOf(evidence)}:${evidence.stamp}:${evidence.page}:${evidence.insightsOnly}`;

/** Runs `task` once at a time: a call during a run gets that run. */
function joined(task: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | null = null;
  return () => {
    running ??= task().finally(() => {
      running = null;
    });
    return running;
  };
}

export function createReadingHistory(deps: {
  items: Pick<ItemRepository, "query" | "subscribe">;
  days: ReadingDayStore;
  meta: MetaStore;
  now: () => number;
  timeZone?: string;
}): ReadingHistory {
  const { items, days, meta } = deps;
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;
  const nowIso = (): string => new Date(deps.now()).toISOString();
  const today = (): string => toLocalDateKey(nowIso(), timeZone)!;

  /** The books changed since the last pass read them. */
  let changed = true;
  items.subscribe(() => {
    changed = true;
  });
  /** The start date the last pass used. */
  let settledStart: string | undefined;
  /** The first day after today some evidence waits for. */
  let waitsFor: string | null = null;
  /**
   * Evidence already in the rows. It never has to be written again: rows are merged, never lost,
   * so a later removal keeps winning over it.
   */
  const settled = new Set<string>();

  const allBooks = (): Promise<Item[]> => items.query({ type: "book", includeDeleted: true });
  const pagesOf = (books: readonly Item[]): ReadingEvidence[] =>
    books.map((book) => pageEvidence(book, timeZone)).filter((found) => found !== null);
  const statusesOf = (books: readonly Item[]): ReadingEvidence[] =>
    books.flatMap((book) => statusEvidence(book, timeZone));

  async function noteFirstOpening(): Promise<void> {
    if ((await meta.get("readingDaysFirstOpen")) !== undefined) return;
    const openedAt = nowIso();
    // The date last: it says the snapshot is there.
    await meta.set("readingDaysSnapshot", statusesOf(await allBooks()));
    await meta.set("readingDaysFirstOpen", openedAt);
  }

  async function keepEvidence(): Promise<void> {
    await noteFirstOpening();
    const start = await meta.get("readingDaysStart");
    const day = today();
    const dayCame = waitsFor !== null && waitsFor <= day;
    if (!changed && start === settledStart && !dayCame) return;

    changed = false;
    try {
      const books = await allBooks();
      const snapshot = (await meta.get("readingDaysSnapshot")) ?? [];
      const found = [
        ...pagesOf(books),
        ...(start === undefined ? [] : evidenceUpTo([...snapshot, ...statusesOf(books)], start)),
      ];
      const later = found.filter(({ readOn }) => readOn > day);
      const due = found.filter(
        (evidence) => evidence.readOn <= day && !settled.has(evidenceKeyOf(evidence)),
      );
      await writeMissing(due);
      for (const evidence of due) settled.add(evidenceKeyOf(evidence));

      if (start !== undefined && snapshot.length > 0) {
        const waiting = evidenceUpTo(snapshot, start).filter(({ readOn }) => readOn > day);
        if (waiting.length < snapshot.length) await meta.set("readingDaysSnapshot", waiting);
      }
      waitsFor = later.map(({ readOn }) => readOn).sort()[0] ?? null;
      settledStart = start;
    } catch (error) {
      changed = true;
      throw error;
    }
  }

  /** Writes only what the rows lack, so a pass with nothing new opens no write transaction. */
  async function writeMissing(evidence: readonly ReadingEvidence[]): Promise<void> {
    if (evidence.length === 0) return;
    const [rows, changes] = await Promise.all([
      days.list(undefined, { includeDeleted: true }),
      Promise.all(evidence.map(keepDay)),
    ]);
    const rowById = new Map(rows.map((row) => [row.id, row]));
    const missing = changes.filter(({ id, apply }) => apply(rowById.get(id)) !== undefined);
    if (missing.length > 0) await days.write(missing);
  }

  const orLater = (task: () => Promise<void>) => () => task().catch(() => undefined);

  return {
    prepare: joined(orLater(noteFirstOpening)),
    keep: joined(orLater(keepEvidence)),

    async insightDays() {
      // Before the rows: a pass running now writes them, then drops the snapshot.
      const [snapshot = [], start] = await Promise.all([
        meta.get("readingDaysSnapshot"),
        meta.get("readingDaysStart"),
      ]);
      const [books, rows] = await Promise.all([
        items.query({ type: "book" }),
        days.list(undefined, { includeDeleted: true }),
      ]);
      const live = new Set(books.map(({ id }) => id));
      const found = new Set<string>();
      const known = new Set<string>();
      for (const row of rows) {
        known.add(dayKeyOf(row));
        if (row.deletedAt === null && live.has(row.bookId)) found.add(row.readOn);
      }
      for (const book of books) {
        const finishDay = datedFinishDay(book, timeZone);
        if (finishDay !== null) found.add(finishDay);
      }
      // Before the server answers, only what this device held at its first opening is the past.
      const statuses =
        start === undefined ? snapshot : evidenceUpTo([...snapshot, ...statusesOf(books)], start);
      const day = today();
      for (const evidence of [...pagesOf(books), ...statuses]) {
        // A day with a row says what it is by itself, removed days included.
        if (!live.has(evidence.bookId) || known.has(dayKeyOf(evidence))) continue;
        if (evidence.readOn <= day) found.add(evidence.readOn);
      }
      return found;
    },
  };
}
