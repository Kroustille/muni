import { describe, expect, it } from "vitest";

import { datedFinishDay, finishDayOf, finishedOnDay } from "@/application/shared/finish-day";
import { updateItem, type Item } from "@/domain/item";
import { makeItem } from "../helpers/item-repository.contract";

const TZ = "Europe/Paris";
/** HLC stamp at 2026-12-10 10:00 UTC. */
const TODAY_STAMP = `${Date.UTC(2026, 11, 10, 10)}-0-device-a`;

const readBook = (patch: Partial<Item> = {}, stamps: Record<string, string> = {}): Item =>
  updateItem(makeItem({ type: "book", status: "read" }), {
    ...patch,
    fieldsUpdatedAt: { status: TODAY_STAMP, ...stamps },
  });

const watchedFilm = (patch: Partial<Item> = {}, stamps: Record<string, string> = {}): Item =>
  updateItem(makeItem({ type: "movie", status: "watched", mediaKind: "film" }), {
    ...patch,
    fieldsUpdatedAt: { status: TODAY_STAMP, ...stamps },
  });

describe("finishDayOf: the one rule that dates a finished book or film", () => {
  it("uses the explicit day", () => {
    expect(finishDayOf(readBook({ finishedOn: "2019-03-12" }), TZ)).toMatchObject({
      kind: "dated",
      day: "2019-03-12",
    });
    expect(finishDayOf(watchedFilm({ watchedAt: "2019-03-12" }), TZ)).toMatchObject({
      kind: "dated",
      day: "2019-03-12",
    });
  });

  it("makes « Je ne sais plus » a finish without a day", () => {
    expect(finishDayOf(readBook({ finishDateUnknown: true }), TZ)).toEqual({ kind: "undated" });
    expect(finishDayOf(watchedFilm({ finishDateUnknown: true }), TZ)).toEqual({
      kind: "undated",
    });
  });

  it("keeps the old fallback to the status stamp for rows saved before the choice", () => {
    expect(finishDayOf(readBook(), TZ)).toMatchObject({ kind: "dated", day: "2026-12-10" });
    expect(
      finishDayOf(readBook({}, { read: `${Date.UTC(2026, 2, 10, 12)}-0-d` }), TZ),
    ).toMatchObject({ kind: "dated", day: "2026-03-10" });
    expect(finishDayOf(watchedFilm(), TZ)).toMatchObject({ kind: "dated", day: "2026-12-10" });
  });

  it("is null for an item that is not finished", () => {
    expect(finishDayOf(readBook({ status: "reading", finishedOn: "2019-03-12" }), TZ)).toBeNull();
    expect(
      finishDayOf(watchedFilm({ status: "to_watch", watchedAt: "2019-03-12" }), TZ),
    ).toBeNull();
    expect(finishDayOf(makeItem({ type: "music_track", artist: "Air" }), TZ)).toBeNull();
  });

  it("orders same-day finishes by the moment the day was written", () => {
    const finish = finishDayOf(
      readBook({ finishedOn: "2026-12-10" }, { finishedOn: TODAY_STAMP }),
      TZ,
    );
    expect(finish).toEqual({
      kind: "dated",
      day: "2026-12-10",
      sortInstant: "2026-12-10T10:00:00.000Z",
    });
    expect(
      finishDayOf(readBook({ finishedOn: "2019-03-12" }, { finishedOn: TODAY_STAMP }), TZ),
    ).toEqual({ kind: "dated", day: "2019-03-12", sortInstant: "2019-03-12T00:00:00.000Z" });
  });
});

describe("datedFinishDay / finishedOnDay", () => {
  it("only dated finishes have a day", () => {
    expect(datedFinishDay(readBook({ finishedOn: "2019-03-12" }), TZ)).toBe("2019-03-12");
    expect(datedFinishDay(readBook({ finishDateUnknown: true }), TZ)).toBeNull();
  });

  it("tells whether the finish day is a given day", () => {
    expect(finishedOnDay(readBook({ finishedOn: "2026-12-10" }), "2026-12-10", TZ)).toBe(true);
    expect(finishedOnDay(readBook({ finishedOn: "2019-03-12" }), "2026-12-10", TZ)).toBe(false);
    expect(finishedOnDay(readBook({ finishDateUnknown: true }), "2026-12-10", TZ)).toBe(false);
    expect(finishedOnDay(readBook(), "2026-12-10", TZ)).toBe(true);
  });
});
