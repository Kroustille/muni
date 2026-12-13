import { describe, expect, it, vi } from "vitest";

import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import {
  computeGoalProgress,
  computeGoalsProgress,
  goalPeriodKey,
  goalPeriodPhase,
  goalProgressRange,
  type GoalProgressDeps,
} from "@/application/memories-growth/goal-progress";
import { updateItem } from "@/domain/item";
import type { GoalCheckin } from "@/domain/goal";
import type { RecapAchievement, RecapDomainId, RecapMusicLineKind } from "@/domain/recap";
import type { Souvenir } from "@/domain/souvenir";
import { makeItem } from "../../helpers/item-repository.contract";
import { createRecapTestDeps } from "../recap/recap-fixtures";
import { buildGoal, buildGoalCheckin, buildSouvenir } from "./fixtures";

const TODAY = "2026-11-20";

let counter = 0;
const uuid = (): string => `e0000000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`;

function event(
  domainId: RecapDomainId,
  occurredOn: string,
  extra: Partial<RecapAchievement> = {},
): RecapAchievement {
  return {
    domainId,
    occurredOn,
    sortInstant: `${occurredOn}T12:00:00.000Z`,
    title: `${domainId} ${occurredOn}`,
    ...extra,
  };
}

function music(occurredOn: string, kind: RecapMusicLineKind): RecapAchievement {
  return event("music_track", occurredOn, { musicLineKind: kind });
}

function deps(
  options: {
    events?: RecapAchievement[];
    souvenirs?: Souvenir[];
    checkins?: GoalCheckin[];
    today?: string;
  } = {},
) {
  const list = vi.fn(
    async (range: { startDate: string; endDate: string }, domains?: readonly RecapDomainId[]) =>
      (options.events ?? []).filter(
        (row) =>
          row.occurredOn >= range.startDate &&
          row.occurredOn <= range.endDate &&
          (domains === undefined || domains.includes(row.domainId)),
      ),
  );
  const value: GoalProgressDeps = {
    domainEvents: { list },
    souvenirs: { list: async () => options.souvenirs ?? [] },
    checkins: { list: async () => options.checkins ?? [] },
    today: options.today ?? TODAY,
    timeZone: "Europe/Paris",
  };
  return { deps: value, list };
}

describe("goal period helpers", () => {
  it("clamps the counted range to today and is empty before the period starts", () => {
    expect(goalProgressRange(buildGoal(), TODAY)).toEqual({
      startDate: "2026-11-01",
      endDate: TODAY,
    });
    expect(
      goalProgressRange(buildGoal({ startDate: "2026-10-01", endDate: "2026-10-31" }), TODAY),
    ).toEqual({ startDate: "2026-10-01", endDate: "2026-10-31" });
    expect(
      goalProgressRange(buildGoal({ startDate: "2026-12-01", endDate: "2026-12-31" }), TODAY),
    ).toBeNull();
  });

  it("tells upcoming, current and ended periods apart (end day included)", () => {
    expect(goalPeriodPhase(buildGoal(), TODAY)).toBe("current");
    expect(goalPeriodPhase(buildGoal({ endDate: TODAY }), TODAY)).toBe("current");
    expect(goalPeriodPhase(buildGoal({ endDate: "2026-11-19" }), TODAY)).toBe("ended");
    expect(
      goalPeriodPhase(buildGoal({ startDate: "2026-11-21", endDate: "2026-11-30" }), TODAY),
    ).toBe("upcoming");
  });

  it("keys a period so a later one celebrates again", () => {
    expect(
      goalPeriodKey(
        buildGoal({ periodKind: "year", startDate: "2026-01-01", endDate: "2026-12-31" }),
      ),
    ).toBe("2026");
    expect(goalPeriodKey(buildGoal())).toBe("2026-11");
    expect(
      goalPeriodKey(
        buildGoal({ periodKind: "week", startDate: "2026-11-16", endDate: "2026-11-22" }),
      ),
    ).toBe("2026-11-16..2026-11-22");
    expect(
      goalPeriodKey(
        buildGoal({ periodKind: "custom", startDate: "2026-11-03", endDate: "2027-01-15" }),
      ),
    ).toBe("2026-11-03..2027-01-15");
  });
});

describe("computeGoalProgress — domain_count", () => {
  it("counts the metric's récap events inside the period only", async () => {
    const { deps: d, list } = deps({
      events: [
        event("book", "2026-10-31"),
        event("book", "2026-11-02"),
        event("book", "2026-11-15"),
        event("movie", "2026-11-03"),
      ],
    });
    const progress = await computeGoalProgress(buildGoal(), d);
    expect(progress.count).toBe(2);
    expect(progress.target).toBe(3);
    expect(progress.isComplete).toBe(false);
    expect(progress.completedOn).toBeNull();
    expect(list).toHaveBeenCalledWith(
      { startDate: "2026-11-01", endDate: TODAY, timeZone: "Europe/Paris" },
      ["book"],
    );
  });

  it("dates completion on the day of the target-th event, newest events first", async () => {
    const { deps: d } = deps({
      events: [
        event("book", "2026-11-12", { sortInstant: "2026-11-12T18:00:00.000Z", title: "C" }),
        event("book", "2026-11-02", { title: "A" }),
        event("book", "2026-11-12", { sortInstant: "2026-11-12T08:00:00.000Z", title: "B" }),
        event("book", "2026-11-18", { title: "D" }),
      ],
    });
    const progress = await computeGoalProgress(buildGoal(), d);
    expect(progress.count).toBe(4);
    expect(progress.isComplete).toBe(true);
    expect(progress.completedOn).toBe("2026-11-12");
    expect(
      progress.countedEvents.map((row) => row.kind === "domain" && row.achievement.title),
    ).toEqual(["D", "C", "B", "A"]);
  });

  it("never counts events after today, even inside the period", async () => {
    const { deps: d } = deps({
      events: [event("book", "2026-11-02"), event("book", "2026-11-25")],
    });
    expect((await computeGoalProgress(buildGoal(), d)).count).toBe(1);
  });

  it("counts nothing for a period that has not started", async () => {
    const { deps: d, list } = deps({ events: [event("book", "2026-11-02")] });
    const progress = await computeGoalProgress(
      buildGoal({ startDate: "2026-12-01", endDate: "2026-12-31" }),
      d,
    );
    expect(progress).toMatchObject({ count: 0, target: 3, isComplete: false, completedOn: null });
    expect(list).not.toHaveBeenCalled();
  });

  it.each([
    ["recipes", "recipe"],
    ["fitness", "fitness"],
    ["plants", "plants"],
  ] as const)("maps metric %s to the récap domain %s", async (metric, domainId) => {
    const { deps: d } = deps({
      events: [event(domainId, "2026-11-04"), event("book", "2026-11-04")],
    });
    const progress = await computeGoalProgress(buildGoal({ metric, targetCount: 1 }), d);
    expect(progress).toMatchObject({ count: 1, isComplete: true, completedOn: "2026-11-04" });
  });

  it("counts music practice (sessions, compositions, sets), not tracks listened to", async () => {
    const { deps: d } = deps({
      events: [
        music("2026-11-01", "composition_session"),
        music("2026-11-02", "practice_session"),
        music("2026-11-03", "improvisation"),
        music("2026-11-04", "composition_finished"),
        music("2026-11-05", "dj_performed"),
        music("2026-11-06", "listened"),
        event("music_track", "2026-11-07"),
      ],
    });
    const progress = await computeGoalProgress(
      buildGoal({ metric: "music_practice", targetCount: 10 }),
      d,
    );
    // 022 FR-078: composition sessions count too.
    expect(progress.count).toBe(5);
  });

  it("counts souvenirs dated in the period, not the deleted ones", async () => {
    const { deps: d, list } = deps({
      souvenirs: [
        buildSouvenir({ id: uuid(), occurredOn: "2026-11-03", title: "Concert" }),
        buildSouvenir({ id: uuid(), occurredOn: "2026-10-30", title: "Avant" }),
        buildSouvenir({
          id: uuid(),
          occurredOn: "2026-11-04",
          deletedAt: "2026-11-05T10:00:00.000Z",
        }),
        buildSouvenir({ id: uuid(), occurredOn: "2026-11-09", title: "Balade" }),
      ],
    });
    const progress = await computeGoalProgress(
      buildGoal({ metric: "souvenirs", targetCount: 2 }),
      d,
    );
    expect(progress).toMatchObject({ count: 2, isComplete: true, completedOn: "2026-11-09" });
    expect(progress.countedEvents.map((row) => row.kind === "souvenir" && row.title)).toEqual([
      "Balade",
      "Concert",
    ]);
    expect(list).not.toHaveBeenCalled();
  });

  it("counts movies like récap: each film and each episode watched", async () => {
    const recapDeps = createRecapTestDeps();
    const film = updateItem(
      makeItem({
        type: "movie",
        status: "watched",
        title: "Anatomie d'une chute",
        watchedAt: "2026-11-02",
      }),
      { fieldsUpdatedAt: { status: "2026-11-02T20:00:00.000Z" } },
    );
    const series = makeItem({
      type: "movie",
      status: "in_progress",
      mediaKind: "series",
      title: "Fleabag",
      episodeProgress: { S1E1: { watchedAt: "2026-11-05" }, S1E2: { watchedAt: "2026-11-06" } },
    });
    await recapDeps.items.put(film, { enqueue: false });
    await recapDeps.items.put(series, { enqueue: false });
    const progress = await computeGoalProgress(buildGoal({ metric: "movies", targetCount: 3 }), {
      ...deps().deps,
      domainEvents: createDomainEventsQuery(recapDeps),
    });
    expect(progress).toMatchObject({ count: 3, isComplete: true, completedOn: "2026-11-06" });
  });

  it("counts finished films and series only when episodes are excluded (annual watch goals)", async () => {
    const { deps: d } = deps({
      events: [
        event("movie", "2026-11-02"),
        event("movie", "2026-11-05", { subtitle: "S1E1" }),
        event("movie", "2026-11-06", { subtitle: "S1E2" }),
      ],
    });
    const progress = await computeGoalProgress(
      { ...buildGoal({ metric: "movies", targetCount: 3 }), excludeEpisodes: true },
      d,
    );
    expect(progress.count).toBe(1);
  });
});

describe("computeGoalProgress — check-ins", () => {
  const goalId = buildGoal().id;

  it("counts this goal's live check-ins inside the period", async () => {
    const { deps: d } = deps({
      checkins: [
        buildGoalCheckin({ id: uuid(), goalId, occurredOn: "2026-11-03" }),
        buildGoalCheckin({ id: uuid(), goalId, occurredOn: "2026-10-28" }),
        buildGoalCheckin({
          id: uuid(),
          goalId,
          occurredOn: "2026-11-05",
          deletedAt: "2026-11-06T08:00:00.000Z",
        }),
        buildGoalCheckin({ id: uuid(), goalId: uuid(), occurredOn: "2026-11-05" }),
        buildGoalCheckin({ id: uuid(), goalId, occurredOn: "2026-11-10", note: "Pain complet" }),
      ],
    });
    const progress = await computeGoalProgress(
      buildGoal({ targetKind: "checkin_count", metric: null, targetCount: 2 }),
      d,
    );
    expect(progress).toMatchObject({
      count: 2,
      target: 2,
      isComplete: true,
      completedOn: "2026-11-10",
    });
    expect(progress.countedEvents[0]).toMatchObject({ kind: "checkin", note: "Pain complet" });
  });

  it("treats a done goal as one step: done on its first check-in", async () => {
    const { deps: d } = deps({
      checkins: [
        buildGoalCheckin({ id: uuid(), goalId, occurredOn: "2026-11-09" }),
        buildGoalCheckin({ id: uuid(), goalId, occurredOn: "2026-11-04" }),
      ],
    });
    const done = buildGoal({ targetKind: "done", metric: null, targetCount: null });
    expect(await computeGoalProgress(done, d)).toMatchObject({
      count: 1,
      target: 1,
      isComplete: true,
      completedOn: "2026-11-04",
    });
    const { deps: empty } = deps();
    expect(await computeGoalProgress(done, empty)).toMatchObject({
      count: 0,
      target: 1,
      isComplete: false,
      completedOn: null,
    });
  });
});

describe("computeGoalsProgress", () => {
  it("reads each source once for many goals and keys results by goal id", async () => {
    const souvenirs = vi.fn(async () => [buildSouvenir({ occurredOn: "2026-11-03" })]);
    const { deps: d, list } = deps({
      events: [
        event("book", "2026-10-15"),
        event("book", "2026-11-02"),
        event("movie", "2026-11-04"),
      ],
    });
    const books = buildGoal({ id: uuid() });
    const octoberBooks = buildGoal({ id: uuid(), startDate: "2026-10-01", endDate: "2026-10-31" });
    const films = buildGoal({ id: uuid(), metric: "movies", targetCount: 1 });
    const memories = buildGoal({ id: uuid(), metric: "souvenirs", targetCount: 1 });
    const result = await computeGoalsProgress([books, octoberBooks, films, memories], {
      ...d,
      souvenirs: { list: souvenirs },
    });
    expect(list).toHaveBeenCalledTimes(1);
    expect(souvenirs).toHaveBeenCalledTimes(1);
    expect(result.get(books.id)?.count).toBe(1);
    expect(result.get(octoberBooks.id)?.count).toBe(1);
    expect(result.get(films.id)).toMatchObject({ count: 1, isComplete: true });
    expect(result.get(memories.id)).toMatchObject({ count: 1, isComplete: true });
  });

  it("skips the domain events entirely when no goal needs them", async () => {
    const { deps: d, list } = deps();
    const manual = buildGoal({ targetKind: "checkin_count", metric: null, targetCount: 2 });
    const result = await computeGoalsProgress([manual], d);
    expect(result.get(manual.id)?.count).toBe(0);
    expect(list).not.toHaveBeenCalled();
    expect((await computeGoalsProgress([], d)).size).toBe(0);
  });
});
