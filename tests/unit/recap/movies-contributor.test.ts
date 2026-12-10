import { describe, expect, it } from "vitest";

import { updateItem } from "@/domain/item";
import { moviesRecapContributor } from "@/application/recap/contributors/movies-contributor";
import { makeItem } from "../../helpers/item-repository.contract";
import { createRecapTestDeps } from "./recap-fixtures";

const THIS_WEEK = { startDate: "2026-12-07", endDate: "2026-12-13", timeZone: "Europe/Paris" };
const ADDED_TODAY = { status: "2026-12-10T10:00:00.000Z", watched: "2026-12-10T10:00:00.000Z" };

describe("moviesRecapContributor", () => {
  it("emits episode lines per watchedAt", async () => {
    const deps = createRecapTestDeps();
    const movie = makeItem({
      type: "movie",
      status: "in_progress",
      mediaKind: "series",
      episodeProgress: {
        S1E1: { watchedAt: "2026-04-02" },
        S1E2: { watchedAt: "2026-04-03" },
      },
    });
    await deps.items.put(movie, { enqueue: false });
    const rows = await moviesRecapContributor.collectAchievements(deps, {
      startDate: "2026-04-01",
      endDate: "2026-04-30",
      timeZone: "Europe/Paris",
    });
    expect(rows).toHaveLength(2);
  });

  it("emits one line for a watched film that also has watchedAt (watchedAt wins)", async () => {
    const deps = createRecapTestDeps();
    const sameDay = updateItem(
      makeItem({
        type: "movie",
        status: "watched",
        title: "Les Misérables",
        watchedAt: "2026-12-09",
      }),
      {
        fieldsUpdatedAt: {
          status: "2026-12-09T10:00:00.000Z",
          watchedAt: "2026-12-09T10:00:00.000Z",
        },
      },
    );
    const backdated = updateItem(
      makeItem({
        type: "movie",
        status: "watched",
        title: "Anatomie d'une chute",
        watchedAt: "2026-12-02",
      }),
      { fieldsUpdatedAt: { status: "2026-12-09T10:00:00.000Z" } },
    );
    await deps.items.put(sameDay, { enqueue: false });
    await deps.items.put(backdated, { enqueue: false });

    const rows = await moviesRecapContributor.collectAchievements(deps, {
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      timeZone: "Europe/Paris",
    });

    expect(rows.map((row) => [row.title, row.occurredOn])).toEqual([
      ["Les Misérables", "2026-12-09"],
      ["Anatomie d'une chute", "2026-12-02"],
    ]);
  });

  it("falls back to the status day when a watched film has no watchedAt", async () => {
    const deps = createRecapTestDeps();
    const film = updateItem(makeItem({ type: "movie", status: "watched" }), {
      fieldsUpdatedAt: { status: "2026-12-09T10:00:00.000Z" },
    });
    await deps.items.put(film, { enqueue: false });

    const rows = await moviesRecapContributor.collectAchievements(deps, {
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      timeZone: "Europe/Paris",
    });

    expect(rows.map((row) => row.occurredOn)).toEqual(["2026-12-09"]);
  });

  it("never dates a film watched on an unknown day", async () => {
    const deps = createRecapTestDeps();
    const film = updateItem(makeItem({ type: "movie", status: "watched", mediaKind: "film" }), {
      finishDateUnknown: true,
      fieldsUpdatedAt: ADDED_TODAY,
    });
    await deps.items.put(film, { enqueue: false });
    expect(await moviesRecapContributor.collectAchievements(deps, THIS_WEEK)).toHaveLength(0);
  });

  it("ignores a stale watchedAt once the film is no longer watched", async () => {
    const deps = createRecapTestDeps();
    const film = makeItem({ type: "movie", status: "to_watch", watchedAt: "2026-12-09" });
    await deps.items.put(film, { enqueue: false });
    expect(await moviesRecapContributor.collectAchievements(deps, THIS_WEEK)).toHaveLength(0);
  });

  it("still lists the episodes of a series marked watched on an unknown day", async () => {
    const deps = createRecapTestDeps();
    const series = updateItem(
      makeItem({
        type: "movie",
        status: "watched",
        mediaKind: "series",
        episodeProgress: { S1E1: { watchedAt: "2026-12-08" } },
      }),
      { finishDateUnknown: true, fieldsUpdatedAt: ADDED_TODAY },
    );
    await deps.items.put(series, { enqueue: false });
    const rows = await moviesRecapContributor.collectAchievements(deps, THIS_WEEK);
    expect(rows.map((row) => [row.occurredOn, row.subtitle])).toEqual([["2026-12-08", "S1E1"]]);
  });

  it("handles HLC fieldsUpdatedAt.watched stamps", async () => {
    const deps = createRecapTestDeps();
    const wallMs = Date.UTC(2026, 3, 5, 18, 0, 0);
    const movie = updateItem(
      makeItem({ type: "movie", status: "watched", watchedAt: "2026-04-05" }),
      {
        fieldsUpdatedAt: { watched: `${wallMs}-0-device`, status: `${wallMs}-1-device` },
      },
    );
    await deps.items.put(movie, { enqueue: false });
    const rows = await moviesRecapContributor.collectAchievements(deps, {
      startDate: "2026-04-01",
      endDate: "2026-04-30",
      timeZone: "Europe/Paris",
    });
    expect(rows.some((row) => row.occurredOn === "2026-04-05")).toBe(true);
  });
});
