import { describe, expect, it } from "vitest";

import {
  READING_DAYS_NAMESPACE,
  holdsUnsyncedReadingDay,
  mergeReadingDay,
  readingDayId,
  readingDayToWire,
  readingDayWireSchema,
  validateReadingDay,
  wireToReadingDay,
  type ReadingDay,
  type ReadingDayWire,
} from "@/domain/reading-day";
import {
  BOOK_ID,
  DEVICE_ONE,
  DEVICE_TWO,
  OTHER_BOOK_ID,
  buildReadingDay,
  seededRandom,
  stampAt,
} from "./fixtures";

const wire = async (overrides: Partial<ReadingDay> = {}): Promise<ReadingDayWire> =>
  readingDayToWire(await buildReadingDay(overrides));

const EARLY = stampAt("2026-12-16T18:00:00.000Z");
const LATE = stampAt("2026-12-16T21:00:00.000Z", DEVICE_TWO);
const REMOVED_AT = "2026-12-16T21:00:00.000Z";

describe("readingDayId", () => {
  it("keeps its fixed namespace and vector: ids already stored depend on them", async () => {
    expect(READING_DAYS_NAMESPACE).toBe("2f9c7d14-6b3e-4a85-8d21-026026026026");
    expect(await readingDayId(BOOK_ID, "2026-12-16")).toBe("cbecb041-0b86-59f3-bbe0-f45e89be99a9");
  });

  it("is the same on two devices, and different per book and per day", async () => {
    const id = await readingDayId(BOOK_ID, "2026-12-16");
    expect(await readingDayId(BOOK_ID, "2026-12-16")).toBe(id);
    expect(await readingDayId(OTHER_BOOK_ID, "2026-12-16")).not.toBe(id);
    expect(await readingDayId(BOOK_ID, "2026-12-17")).not.toBe(id);
  });
});

describe("validateReadingDay", () => {
  it("accepts today and any past day, refuses a future or malformed one", () => {
    expect(validateReadingDay("2026-12-16", "2026-12-16")).toBeNull();
    expect(validateReadingDay("1987-02-01", "2026-12-16")).toBeNull();
    expect(validateReadingDay("2026-12-17", "2026-12-16")).toBe("future_day");
    expect(validateReadingDay("2026-02-30", "2026-12-16")).toBe("invalid_day");
    expect(validateReadingDay("16/12/2026", "2026-12-16")).toBe("invalid_day");
  });
});

describe("reading day wire", () => {
  it("round-trips through snake_case, stamps included", async () => {
    const day = await buildReadingDay({
      page: 212,
      insightsOnly: true,
      deletedAt: REMOVED_AT,
      fieldsUpdatedAt: { page: EARLY, deletedAt: LATE },
    });
    const sent = readingDayToWire(day);
    expect(sent).toEqual({
      id: day.id,
      book_id: BOOK_ID,
      read_on: "2026-12-16",
      page: 212,
      insights_only: true,
      created_at: "2026-12-16T20:00:00.000Z",
      deleted_at: REMOVED_AT,
      fields_updated_at: { page: EARLY, deleted_at: LATE },
      server_updated_at: null,
    });
    expect(readingDayWireSchema.parse(sent)).toEqual(sent);
    expect(wireToReadingDay(sent)).toEqual(day);
    expect(readingDayToWire(day, REMOVED_AT).server_updated_at).toBe(REMOVED_AT);
  });

  it.each([
    ["an unknown key", { user_id: DEVICE_ONE }],
    ["a bad day", { read_on: "2026-13-01" }],
    ["a negative page", { page: -1 }],
    ["a fractional page", { page: 1.5 }],
  ])("refuses %s", async (_name, change) => {
    const valid = await wire();
    expect(readingDayWireSchema.safeParse(valid).success).toBe(true);
    expect(readingDayWireSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});

describe("mergeReadingDay", () => {
  it("takes the page and the removal each by their own stamp", async () => {
    const paged = await wire({ page: 50, fieldsUpdatedAt: { page: LATE, deletedAt: EARLY } });
    const removed = await wire({
      page: 40,
      deletedAt: REMOVED_AT,
      fieldsUpdatedAt: { page: EARLY, deletedAt: LATE },
    });
    const merged = mergeReadingDay(paged, removed);
    expect(merged).toMatchObject({ page: 50, deleted_at: REMOVED_AT });
    expect(merged.fields_updated_at).toEqual({ page: LATE, deleted_at: LATE });
    expect(mergeReadingDay(removed, paged)).toEqual(merged);
  });

  it("brings a removed day back only for a later record", async () => {
    const live = (stamp: string) => wire({ fieldsUpdatedAt: { deletedAt: stamp } });
    const removed = (stamp: string) =>
      wire({ deletedAt: REMOVED_AT, fieldsUpdatedAt: { deletedAt: stamp } });
    expect(mergeReadingDay(await live(LATE), await removed(EARLY)).deleted_at).toBeNull();
    expect(mergeReadingDay(await live(EARLY), await removed(LATE)).deleted_at).toBe(REMOVED_AT);
  });

  it("never lets equal stamps turn a removal into a record", async () => {
    const live = await wire({ fieldsUpdatedAt: { deletedAt: LATE } });
    const removed = await wire({ deletedAt: REMOVED_AT, fieldsUpdatedAt: { deletedAt: LATE } });
    expect(mergeReadingDay(live, removed).deleted_at).toBe(REMOVED_AT);
    expect(mergeReadingDay(removed, live).deleted_at).toBe(REMOVED_AT);
  });

  it("is reading as soon as one side says so, whatever the stamps", async () => {
    const insights = await wire({ insightsOnly: true, fieldsUpdatedAt: { deletedAt: LATE } });
    const reading = await wire({ fieldsUpdatedAt: { deletedAt: EARLY } });
    expect(mergeReadingDay(insights, reading).insights_only).toBe(false);
    expect(mergeReadingDay(reading, insights).insights_only).toBe(false);
    expect(mergeReadingDay(insights, insights).insights_only).toBe(true);
  });

  it("keeps the earliest creation, compared as instants", async () => {
    const paris = await wire({ createdAt: "2026-12-16T20:30:00.000+01:00" });
    const utc = await wire({ createdAt: "2026-12-16T20:00:00.000Z" });
    expect(mergeReadingDay(paris, utc).created_at).toBe("2026-12-16T20:30:00.000+01:00");
    expect(mergeReadingDay(utc, paris).created_at).toBe("2026-12-16T20:30:00.000+01:00");
  });

  it("is commutative, associative and idempotent over any three copies", async () => {
    const base = await wire();
    const random = seededRandom(26);
    // Few distinct stamps, so that equal ones meet often.
    const stamps = [undefined, EARLY, LATE, stampAt("2026-12-16T18:00:00.000Z", DEVICE_TWO)];
    const copy = (): ReadingDayWire => {
      const page = random.pick(stamps);
      const deleted = random.pick(stamps);
      return {
        ...base,
        page: random.pick([null, 0, 9, 10]),
        insights_only: random.pick([true, false]),
        created_at: random.pick([base.created_at, "2026-12-16T21:00:00.000+01:00", REMOVED_AT]),
        deleted_at: random.pick([null, REMOVED_AT, "2026-12-16T18:00:00.000Z"]),
        fields_updated_at: {
          ...(page === undefined ? {} : { page }),
          ...(deleted === undefined ? {} : { deleted_at: deleted }),
        },
      };
    };
    for (let round = 0; round < 3000; round++) {
      const [a, b, c] = [copy(), copy(), copy()];
      expect(mergeReadingDay(a, b)).toEqual(mergeReadingDay(b, a));
      expect(mergeReadingDay(mergeReadingDay(a, b), c)).toEqual(
        mergeReadingDay(a, mergeReadingDay(b, c)),
      );
      expect(mergeReadingDay(a, a)).toEqual(a);
      // A row the server answer may replace loses neither its removal nor its reading.
      if (a.fields_updated_at.deleted_at !== undefined && !holdsUnsyncedReadingDay(a, b)) {
        const merged = mergeReadingDay(a, b);
        expect(merged.deleted_at === null).toBe(b.deleted_at === null);
        expect(merged.insights_only).toBe(b.insights_only);
      }
    }
  });
});

describe("holdsUnsyncedReadingDay", () => {
  it("is true for a later or missing stamp, false once the server has everything", async () => {
    const early = await wire({ fieldsUpdatedAt: { deletedAt: EARLY } });
    const late = await wire({ fieldsUpdatedAt: { deletedAt: LATE } });
    const paged = await wire({ page: 9, fieldsUpdatedAt: { deletedAt: EARLY, page: EARLY } });
    expect(holdsUnsyncedReadingDay(late, early)).toBe(true);
    expect(holdsUnsyncedReadingDay(paged, early)).toBe(true);
    expect(holdsUnsyncedReadingDay(early, late)).toBe(false);
    expect(holdsUnsyncedReadingDay(early, early)).toBe(false);
  });

  it("is true for a reading day the server only knows as an insights one, not the reverse", async () => {
    const reading = await wire({ fieldsUpdatedAt: { deletedAt: EARLY } });
    const insights = await wire({ insightsOnly: true, fieldsUpdatedAt: { deletedAt: LATE } });
    expect(holdsUnsyncedReadingDay(reading, insights)).toBe(true);
    const older = { ...insights, fields_updated_at: { deleted_at: EARLY } };
    expect(holdsUnsyncedReadingDay(older, reading)).toBe(false);
  });

  it("is true for a removal the server holds as a record under the same stamp", async () => {
    const live = await wire({ fieldsUpdatedAt: { deletedAt: LATE } });
    const removed = await wire({ deletedAt: REMOVED_AT, fieldsUpdatedAt: { deletedAt: LATE } });
    expect(holdsUnsyncedReadingDay(removed, live)).toBe(true);
    expect(holdsUnsyncedReadingDay(live, removed)).toBe(false);
  });
});
