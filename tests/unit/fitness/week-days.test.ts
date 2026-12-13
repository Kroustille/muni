import { describe, expect, it } from "vitest";

import { weekDays, type WeekDay } from "@/domain/fitness/adherence";
import { tPlural } from "@/i18n";
import { scheduledSession, skipRecord, template, workoutLog } from "./fixtures";

/** 019 FR-063, US6: the week strip, one day per cell, fait / prévu / passé. */

/** Wednesday 9 December 2026: the week runs from Monday 7 to Sunday 13. */
const WEDNESDAY = "2026-12-09";

const day = (days: WeekDay[], calendarDate: string) => {
  const found = days.find((entry) => entry.calendarDate === calendarDate);
  if (found === undefined) throw new Error(`no cell for ${calendarDate}`);
  return found;
};

const states = (days: WeekDay[]) => days.map((entry) => entry.state);

describe("weekDays: seven cells, Monday first", () => {
  it("starts on Monday and ends on Sunday, each cell with its ISO weekday", () => {
    const view = weekDays([], [], [], [], WEDNESDAY);
    expect(view.weekStart).toBe("2026-12-07");
    expect(view.days.map((entry) => entry.calendarDate)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
    expect(view.days.map((entry) => entry.isoWeekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(states(view.days)).toEqual(Array(7).fill("none"));
    expect(view.completedCount).toBe(0);
  });

  it("keeps the week of a Sunday (not the next one) and crosses a year", () => {
    expect(weekDays([], [], [], [], "2026-12-13").weekStart).toBe("2026-12-07");
    expect(weekDays([], [], [], [], "2026-12-07").weekStart).toBe("2026-12-07");
    const newYear = weekDays([], [], [], [], "2026-12-31");
    expect(newYear.weekStart).toBe("2026-12-28");
    expect(newYear.days.at(-1)?.calendarDate).toBe("2027-01-03");
  });
});

describe("weekDays: fait, prévu, passé", () => {
  it("marks a day fait for any completed workout, a séance libre included", () => {
    const free = workoutLog({ calendarDate: "2026-12-08", sessionTemplateId: null });
    const view = weekDays([], [], [free], [], WEDNESDAY);
    expect(day(view.days, "2026-12-08")).toMatchObject({
      state: "done",
      done: 1,
      planned: 0,
      skipped: 0,
    });
  });

  it("marks a planned séance prévu until it is done", () => {
    const upper = template();
    const tomorrow = scheduledSession({ calendarDate: "2026-12-10", sessionTemplateId: upper.id });
    const view = weekDays([tomorrow], [upper], [], [], WEDNESDAY);
    expect(day(view.days, "2026-12-10")).toMatchObject({ state: "planned", planned: 1, done: 0 });
  });

  it("marks a passed séance passé", () => {
    const upper = template();
    const saturday = scheduledSession({ calendarDate: "2026-12-12", sessionTemplateId: upper.id });
    const view = weekDays([saturday], [upper], [], [skipRecord(saturday)], WEDNESDAY);
    expect(day(view.days, "2026-12-12")).toMatchObject({
      state: "skipped",
      skipped: 1,
      planned: 0,
    });
  });

  it("counts a planned séance done when its workout is linked, or is the same séance that day", () => {
    const upper = template();
    const legs = template({ title: "Jambes" });
    const linked = scheduledSession({ calendarDate: "2026-12-07", sessionTemplateId: upper.id });
    const sameSeance = scheduledSession({ calendarDate: "2026-12-08", sessionTemplateId: legs.id });
    const view = weekDays(
      [linked, sameSeance],
      [upper, legs],
      [
        workoutLog({
          calendarDate: "2026-12-07",
          sessionTemplateId: upper.id,
          scheduledSessionId: linked.id,
        }),
        // Started from the séance page, not from « Prévu »: still the séance planned that day.
        workoutLog({ calendarDate: "2026-12-08", sessionTemplateId: legs.id }),
      ],
      [],
      WEDNESDAY,
    );
    expect(day(view.days, "2026-12-07")).toMatchObject({ state: "done", done: 1, planned: 0 });
    expect(day(view.days, "2026-12-08")).toMatchObject({ state: "done", done: 1, planned: 0 });
  });

  it("lets one workout fulfil one planned séance only", () => {
    const upper = template();
    const morning = scheduledSession({ calendarDate: "2026-12-09", sessionTemplateId: upper.id });
    const evening = scheduledSession({
      calendarDate: "2026-12-09",
      sessionTemplateId: upper.id,
      sortOrder: 1,
    });
    const once = workoutLog({ calendarDate: "2026-12-09", sessionTemplateId: upper.id });
    const view = weekDays([morning, evening], [upper], [once], [], WEDNESDAY);
    expect(day(view.days, "2026-12-09")).toMatchObject({ state: "done", done: 1, planned: 1 });
  });

  it("prefers fait over prévu over passé on the same day", () => {
    const upper = template();
    const legs = template({ title: "Jambes" });
    const passed = scheduledSession({ calendarDate: "2026-12-11", sessionTemplateId: legs.id });
    const stillPlanned = scheduledSession({
      calendarDate: "2026-12-11",
      sessionTemplateId: upper.id,
      sortOrder: 1,
    });
    const both = weekDays(
      [passed, stillPlanned],
      [upper, legs],
      [],
      [skipRecord(passed)],
      WEDNESDAY,
    );
    expect(day(both.days, "2026-12-11")).toMatchObject({
      state: "planned",
      planned: 1,
      skipped: 1,
    });

    const free = workoutLog({ calendarDate: "2026-12-11" });
    const all = weekDays(
      [passed, stillPlanned],
      [upper, legs],
      [free],
      [skipRecord(passed)],
      WEDNESDAY,
    );
    expect(day(all.days, "2026-12-11")).toMatchObject({
      state: "done",
      done: 1,
      planned: 1,
      skipped: 1,
    });
  });
});

describe("weekDays: what does not count", () => {
  it("leaves out deleted workouts, deleted plans and an undone « Passer »", () => {
    const upper = template();
    const removed = scheduledSession({
      calendarDate: "2026-12-10",
      sessionTemplateId: upper.id,
      deletedAt: "2026-12-09T08:00:00.000Z",
    });
    const passedThenUndone = scheduledSession({
      calendarDate: "2026-12-12",
      sessionTemplateId: upper.id,
    });
    const view = weekDays(
      [removed, passedThenUndone],
      [upper],
      [workoutLog({ calendarDate: "2026-12-08", deletedAt: "2026-12-09T08:00:00.000Z" })],
      [skipRecord(passedThenUndone, { deletedAt: "2026-12-09T09:00:00.000Z" })],
      WEDNESDAY,
    );
    expect(day(view.days, "2026-12-08").state).toBe("none");
    expect(day(view.days, "2026-12-10").state).toBe("none");
    expect(day(view.days, "2026-12-12")).toMatchObject({ state: "planned", skipped: 0 });
    expect(view.completedCount).toBe(0);
  });

  it("never counts an in-progress or abandoned workout as fait", () => {
    const view = weekDays(
      [],
      [],
      [
        workoutLog({ calendarDate: "2026-12-09", status: "in_progress", completedAt: null }),
        workoutLog({ calendarDate: "2026-12-08", status: "abandoned" }),
      ],
      [],
      WEDNESDAY,
    );
    expect(states(view.days)).toEqual(Array(7).fill("none"));
    expect(view.completedCount).toBe(0);
  });

  it("drops a plan whose séance was deleted, unless something happened on it", () => {
    const gone = template({ deletedAt: "2026-12-08T10:00:00.000Z" });
    const orphan = scheduledSession({ calendarDate: "2026-12-10", sessionTemplateId: gone.id });
    const passed = scheduledSession({ calendarDate: "2026-12-07", sessionTemplateId: gone.id });
    const view = weekDays([orphan, passed], [gone], [], [skipRecord(passed)], WEDNESDAY);
    expect(day(view.days, "2026-12-10").state).toBe("none");
    expect(day(view.days, "2026-12-07").state).toBe("skipped");
  });

  it("ignores everything outside the week", () => {
    const upper = template();
    const view = weekDays(
      [scheduledSession({ calendarDate: "2026-12-14", sessionTemplateId: upper.id })],
      [upper],
      [workoutLog({ calendarDate: "2026-12-06" }), workoutLog({ calendarDate: "2026-12-14" })],
      [],
      WEDNESDAY,
    );
    expect(states(view.days)).toEqual(Array(7).fill("none"));
    expect(view.completedCount).toBe(0);
  });
});

describe("weekDays: « {n} séances cette semaine »", () => {
  it("counts the week's completed workouts, two on one day included, for tPlural", () => {
    const view = weekDays(
      [],
      [],
      [
        workoutLog({ calendarDate: "2026-12-07" }),
        workoutLog({ calendarDate: "2026-12-09" }),
        workoutLog({ calendarDate: "2026-12-09" }),
      ],
      [],
      WEDNESDAY,
    );
    expect(day(view.days, "2026-12-09").done).toBe(2);
    expect(view.completedCount).toBe(3);
    expect(tPlural("fitness.home.weekCount", view.completedCount)).toBe("3 séances cette semaine");
    const one = weekDays([], [], [workoutLog({ calendarDate: "2026-12-07" })], [], WEDNESDAY);
    expect(tPlural("fitness.home.weekCount", one.completedCount)).toBe("1 séance cette semaine");
  });
});
