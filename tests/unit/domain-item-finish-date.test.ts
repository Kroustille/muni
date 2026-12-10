import { describe, expect, it } from "vitest";

import {
  itemToWire,
  itemWireSchema,
  newItem,
  updateItem,
  wireToItem,
  type Item,
} from "@/domain/item";
import {
  clearedFinishDatePatch,
  finishDateChoiceOf,
  finishDateForStatus,
  finishDateIsAfter,
  finishDatePatch,
  isValidFinishDate,
  latestServerFinishDate,
  recordedFinishDate,
} from "@/domain/item-finish";

const ID = "6f1c1d52-7a53-4a3e-9a47-0d8f6b6f2a10";
const NOW = "2026-01-01T10:00:00.000Z";

function wire(type: "book" | "movie" | "recipe", overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    type,
    title: "Titre",
    created_at: NOW,
    author: null,
    status: type === "book" ? "read" : type === "movie" ? "watched" : null,
    recommended_by: null,
    rating: null,
    notes: null,
    quantity: null,
    checked: false,
    ingredients: null,
    steps: null,
    deleted_at: null,
    fields_updated_at: {},
    server_updated_at: NOW,
    ...overrides,
  };
}

const book = (overrides: Partial<Item> = {}): Item => ({
  ...newItem({ id: ID, type: "book", title: "L'Étranger", createdAt: NOW, status: "read" }),
  ...overrides,
});

const movie = (overrides: Partial<Item> = {}): Item => ({
  ...newItem({
    id: ID,
    type: "movie",
    title: "Le Mépris",
    createdAt: NOW,
    status: "watched",
    mediaKind: "film",
  }),
  ...overrides,
});

describe("finish date fields on Item", () => {
  it("defaults to no date and a known date for new items", () => {
    const item = newItem({ id: ID, type: "book", title: "L'Étranger", createdAt: NOW });
    expect(item.finishedOn).toBeNull();
    expect(item.finishDateUnknown).toBe(false);
  });

  it("round-trips finished_on and finish_date_unknown through the wire", () => {
    const parsed = itemWireSchema.parse(wire("book", { finished_on: "2019-03-12" }));
    const item = wireToItem(parsed);
    expect(item.finishedOn).toBe("2019-03-12");
    expect(item.finishDateUnknown).toBe(false);
    const back = itemToWire(item);
    expect(back.finished_on).toBe("2019-03-12");
    expect(back.finish_date_unknown).toBe(false);

    const unknown = wireToItem(itemWireSchema.parse(wire("movie", { finish_date_unknown: true })));
    expect(unknown.finishDateUnknown).toBe(true);
  });

  it("reads rows from older clients without the new keys", () => {
    const item = wireToItem(itemWireSchema.parse(wire("book")));
    expect(item.finishedOn).toBeNull();
    expect(item.finishDateUnknown).toBe(false);
  });

  it.each(["2019-3-12", "12/03/2019", "2019-02-30", "1899-12-31", "inconnue", ""])(
    "rejects finished_on %j",
    (value) => {
      expect(itemWireSchema.safeParse(wire("book", { finished_on: value })).success).toBe(false);
    },
  );

  it("keeps finished_on for books and the unknown flag for books and films", () => {
    expect(itemWireSchema.safeParse(wire("movie", { finished_on: "2019-03-12" })).success).toBe(
      false,
    );
    expect(itemWireSchema.safeParse(wire("recipe", { finish_date_unknown: true })).success).toBe(
      false,
    );
    expect(itemWireSchema.safeParse(wire("recipe", { finish_date_unknown: false })).success).toBe(
      true,
    );
  });

  it("still updates items stored on a device before these fields existed", () => {
    const legacy = book() as unknown as Record<string, unknown>;
    delete legacy.finishedOn;
    delete legacy.finishDateUnknown;
    const updated = updateItem(legacy as unknown as Item, { title: "La Peste" });
    expect(updated.finishedOn).toBeNull();
    expect(updated.finishDateUnknown).toBe(false);
    expect(recordedFinishDate(legacy as unknown as Item)).toEqual({ kind: "unrecorded" });
    expect(itemWireSchema.safeParse(itemToWire(legacy as unknown as Item)).success).toBe(true);
  });

  it("validates finishedOn on update", () => {
    expect(() => updateItem(book(), { finishedOn: "2019-13-01" })).toThrow();
    expect(updateItem(book(), { finishedOn: "2019-03-12" }).finishedOn).toBe("2019-03-12");
  });
});

describe("finish date rules", () => {
  it("accepts real calendar days from 1900", () => {
    expect(isValidFinishDate("1900-01-01")).toBe(true);
    expect(isValidFinishDate("2024-02-29")).toBe(true);
    expect(isValidFinishDate("2023-02-29")).toBe(false);
    expect(isValidFinishDate("1899-12-31")).toBe(false);
  });

  it("compares calendar days", () => {
    expect(finishDateIsAfter("2026-12-11", "2026-12-10")).toBe(true);
    expect(finishDateIsAfter("2026-12-10", "2026-12-10")).toBe(false);
  });

  it("lets the server accept tomorrow in UTC (a phone east of UTC is already there)", () => {
    expect(latestServerFinishDate(new Date("2026-12-10T23:30:00.000Z"))).toBe("2026-12-11");
    expect(latestServerFinishDate(new Date("2026-12-31T08:00:00.000Z"))).toBe("2027-01-01");
  });
});

describe("recordedFinishDate", () => {
  it("is null while the book or film is not finished", () => {
    expect(recordedFinishDate(book({ status: "reading" }))).toBeNull();
    expect(recordedFinishDate(movie({ status: "to_watch" }))).toBeNull();
    expect(
      recordedFinishDate(newItem({ id: ID, type: "recipe", title: "Soupe", createdAt: NOW })),
    ).toBeNull();
  });

  it("gives the explicit day first, then « unknown », then nothing recorded", () => {
    expect(recordedFinishDate(book({ finishedOn: "2019-03-12" }))).toEqual({
      kind: "date",
      date: "2019-03-12",
    });
    expect(recordedFinishDate(movie({ watchedAt: "2019-03-12" }))).toEqual({
      kind: "date",
      date: "2019-03-12",
    });
    expect(recordedFinishDate(book({ finishDateUnknown: true }))).toEqual({ kind: "unknown" });
    expect(recordedFinishDate(movie({ finishDateUnknown: true }))).toEqual({ kind: "unknown" });
    expect(recordedFinishDate(book())).toEqual({ kind: "unrecorded" });
  });

  it("lets an explicit date win over a stale unknown flag", () => {
    expect(recordedFinishDate(book({ finishedOn: "2019-03-12", finishDateUnknown: true }))).toEqual(
      { kind: "date", date: "2019-03-12" },
    );
  });
});

describe("finishDatePatch", () => {
  it("writes the day and clears the unknown flag", () => {
    expect(finishDatePatch("book", { kind: "today" }, "2026-12-10")).toEqual({
      finishedOn: "2026-12-10",
      finishDateUnknown: false,
    });
    expect(finishDatePatch("movie", { kind: "date", date: "2019-03-12" }, "2026-12-10")).toEqual({
      watchedAt: "2019-03-12",
      finishDateUnknown: false,
    });
  });

  it("« Je ne sais plus » clears the day and sets the flag", () => {
    expect(finishDatePatch("book", { kind: "unknown" }, "2026-12-10")).toEqual({
      finishedOn: null,
      finishDateUnknown: true,
    });
    expect(finishDatePatch("movie", { kind: "unknown" }, "2026-12-10")).toEqual({
      watchedAt: null,
      finishDateUnknown: true,
    });
  });

  it("clears both when the item leaves its finished status", () => {
    expect(clearedFinishDatePatch("book")).toEqual({ finishedOn: null, finishDateUnknown: false });
    expect(clearedFinishDatePatch("movie")).toEqual({ watchedAt: null, finishDateUnknown: false });
  });
});

describe("finishDateForStatus", () => {
  it("dates Lu / Vu today and clears the day on any other status", () => {
    expect(finishDateForStatus("book", "read", "2026-12-10")).toEqual({
      finishedOn: "2026-12-10",
      finishDateUnknown: false,
    });
    expect(finishDateForStatus("book", "reading", "2026-12-10")).toEqual({
      finishedOn: null,
      finishDateUnknown: false,
    });
    expect(finishDateForStatus("movie", "watched", "2026-12-10")).toEqual({
      watchedAt: "2026-12-10",
      finishDateUnknown: false,
    });
    expect(finishDateForStatus("movie", "to_watch", "2026-12-10")).toEqual({
      watchedAt: null,
      finishDateUnknown: false,
    });
    expect(finishDateForStatus("music_track", "listened", "2026-12-10")).toEqual({});
  });
});

describe("finishDateChoiceOf", () => {
  it("selects the choice matching what is stored", () => {
    expect(finishDateChoiceOf(book({ finishedOn: "2026-12-10" }), "2026-12-10")).toEqual({
      kind: "today",
    });
    expect(finishDateChoiceOf(book({ finishedOn: "2019-03-12" }), "2026-12-10")).toEqual({
      kind: "date",
      date: "2019-03-12",
    });
    expect(finishDateChoiceOf(movie({ finishDateUnknown: true }), "2026-12-10")).toEqual({
      kind: "unknown",
    });
    expect(finishDateChoiceOf(book(), "2026-12-10")).toBeNull();
    expect(finishDateChoiceOf(book({ status: "reading" }), "2026-12-10")).toBeNull();
  });
});
