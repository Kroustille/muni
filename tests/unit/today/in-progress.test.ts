import { describe, expect, it } from "vitest";

import {
  IN_PROGRESS_LIMIT,
  lastTouchedMs,
  selectInProgress,
  selectTodayWorkout,
} from "@/application/today/in-progress";
import { formatHlc } from "@/domain/clock";
import { updateItem, type Item } from "@/domain/item";
import { makeItem } from "../../helpers/item-repository.contract";
import { scheduledSession, skipRecord, template, workoutLog } from "../fitness/fixtures";

const touched = (item: Item, iso: string): Item =>
  updateItem(item, { fieldsUpdatedAt: { ...item.fieldsUpdatedAt, status: iso } });

describe("selectInProgress (016 US7 scenario 2)", () => {
  it("shows a book being read with « p. 212 sur 580 » and its gauge", () => {
    const book = makeItem({ type: "book", status: "reading", pagesRead: 212, pageCount: 580 });
    expect(selectInProgress([book])).toEqual([
      { kind: "book", item: book, pagesRead: 212, pageCount: 580, percent: 37 },
    ]);
  });

  it("keeps a book being read without pages, and without a gauge when the total is unknown", () => {
    const noPages = makeItem({ type: "book", status: "reading", pageCount: 300 });
    const pageOnly = makeItem({ type: "book", status: "reading", pagesRead: 40 });
    const cards = selectInProgress([noPages, pageOnly]);
    expect(cards).toContainEqual({
      kind: "book",
      item: noPages,
      pagesRead: null,
      pageCount: null,
      percent: null,
    });
    expect(cards).toContainEqual({
      kind: "book",
      item: pageOnly,
      pagesRead: 40,
      pageCount: null,
      percent: null,
    });
  });

  it("clamps the gauge to 100 % (stale synced data the domain would now refuse)", () => {
    const book: Item = {
      ...makeItem({ type: "book", status: "reading", pageCount: 580 }),
      pagesRead: 610,
    };
    expect(selectInProgress([book])[0]).toMatchObject({ percent: 100 });
  });

  it("shows a series in progress with its next episode (« S2 · épisode 3 »)", () => {
    const series = makeItem({
      type: "movie",
      status: "in_progress",
      mediaKind: "series",
      nextEpisodeKey: "S2E3",
    });
    expect(selectInProgress([series])).toEqual([
      { kind: "series", item: series, next: { season: 2, episode: 3 } },
    ]);
  });

  it("works the next episode out from progress when it was not stored", () => {
    const series = makeItem({
      type: "movie",
      status: "in_progress",
      mediaKind: "series",
      episodeProgress: { S1E1: { watchedAt: "2026-12-01" }, S1E2: { watchedAt: "2026-12-02" } },
    });
    expect(selectInProgress([series])[0]).toMatchObject({ next: { season: 1, episode: 3 } });
  });

  it("leaves out everything that is not being read or watched", () => {
    const items = [
      makeItem({ type: "book", status: "to_read" }),
      makeItem({ type: "book", status: "read" }),
      makeItem({ type: "book", status: "paused" }),
      // 003 refuses En cours on films; even a stale row stays out.
      { ...makeItem({ type: "movie", mediaKind: "film" }), status: "in_progress" } as Item,
      makeItem({ type: "movie", status: "to_watch", mediaKind: "series" }),
      makeItem({ type: "movie", status: "watched", mediaKind: "series" }),
      makeItem({ type: "shopping", title: "Pain" }),
      updateItem(makeItem({ type: "book", status: "reading" }), {
        deletedAt: "2026-12-01T10:00:00.000Z",
      }),
    ];
    expect(selectInProgress(items)).toEqual([]);
  });

  it("puts the most recently touched first and keeps at most four", () => {
    const books = [1, 2, 3, 4, 5].map((day) =>
      touched(
        makeItem({ type: "book", status: "reading", title: `Livre ${day}` }),
        `2026-12-0${day}T10:00:00.000Z`,
      ),
    );
    const series = touched(
      makeItem({ type: "movie", status: "in_progress", mediaKind: "series", title: "Série" }),
      "2026-12-03T12:00:00.000Z",
    );
    const titles = selectInProgress([...books, series]).map((card) => card.item.title);
    expect(IN_PROGRESS_LIMIT).toBe(4);
    expect(titles).toEqual(["Livre 5", "Livre 4", "Série", "Livre 3"]);
  });
});

describe("lastTouchedMs", () => {
  it("reads HLC field stamps and falls back to the creation date", () => {
    const created = makeItem({ type: "book", createdAt: "2026-11-01T10:00:00.000Z" });
    expect(lastTouchedMs(created)).toBe(Date.parse("2026-11-01T10:00:00.000Z"));

    const stamp = formatHlc({
      wallMs: Date.parse("2026-12-05T08:00:00.000Z"),
      counter: 0,
      deviceId: "device",
    });
    const edited = updateItem(created, { fieldsUpdatedAt: { pagesRead: stamp, title: "garbage" } });
    expect(lastTouchedMs(edited)).toBe(Date.parse("2026-12-05T08:00:00.000Z"));
  });
});

describe("selectTodayWorkout (019 FR-064, US6 scenario 4)", () => {
  const TODAY = "2026-12-09";
  const upper = template({ title: "Haut du corps" });
  const legs = template({ title: "Jambes" });

  it("shows a workout in progress with Reprendre, even when another séance is planned today", () => {
    const live = workoutLog({
      title: "Séance du soir",
      calendarDate: "2026-12-08",
      status: "in_progress",
      completedAt: null,
    });
    const planned = scheduledSession({ calendarDate: TODAY, sessionTemplateId: upper.id });
    expect(
      selectTodayWorkout({
        workouts: [live],
        plannedToday: [planned],
        templates: [upper],
        skips: [],
        dateKey: TODAY,
      }),
    ).toEqual({ kind: "workout", status: "live", workoutId: live.id, title: "Séance du soir" });
  });

  it("shows the first séance planned today with Commencer, its séance and its plan", () => {
    const second = scheduledSession({
      calendarDate: TODAY,
      sessionTemplateId: legs.id,
      sortOrder: 1,
    });
    const first = scheduledSession({ calendarDate: TODAY, sessionTemplateId: upper.id });
    expect(
      selectTodayWorkout({
        workouts: [],
        plannedToday: [second, first],
        templates: [upper, legs],
        skips: [],
        dateKey: TODAY,
      }),
    ).toEqual({
      kind: "workout",
      status: "planned",
      title: "Haut du corps",
      template: upper,
      scheduled: first,
    });
  });

  it("skips a plan already done, passed or removed, and one whose séance was deleted", () => {
    const done = scheduledSession({ calendarDate: TODAY, sessionTemplateId: upper.id });
    const passed = scheduledSession({
      calendarDate: TODAY,
      sessionTemplateId: legs.id,
      sortOrder: 1,
    });
    const removed = scheduledSession({
      calendarDate: TODAY,
      sessionTemplateId: legs.id,
      sortOrder: 2,
      deletedAt: "2026-12-09T08:00:00.000Z",
    });
    const gone = template({ title: "Ancienne", deletedAt: "2026-12-08T08:00:00.000Z" });
    const orphan = scheduledSession({
      calendarDate: TODAY,
      sessionTemplateId: gone.id,
      sortOrder: 3,
    });
    expect(
      selectTodayWorkout({
        workouts: [
          workoutLog({
            calendarDate: TODAY,
            sessionTemplateId: upper.id,
            scheduledSessionId: done.id,
          }),
        ],
        plannedToday: [done, passed, removed, orphan],
        templates: [upper, legs, gone],
        skips: [skipRecord(passed)],
        dateKey: TODAY,
      }),
    ).toBeNull();
  });

  it("is empty with nothing in progress and nothing planned, and ignores deleted workouts", () => {
    const deleted = workoutLog({
      status: "in_progress",
      completedAt: null,
      deletedAt: "2026-12-09T08:00:00.000Z",
    });
    expect(
      selectTodayWorkout({
        workouts: [deleted, workoutLog({ calendarDate: TODAY })],
        plannedToday: [],
        templates: [],
        skips: [],
        dateKey: TODAY,
      }),
    ).toBeNull();
  });
});
