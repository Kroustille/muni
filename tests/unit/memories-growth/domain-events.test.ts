import { describe, expect, it, vi } from "vitest";

import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import type { DomainRecapContributor } from "@/application/recap/contributor-types";
import { RECAP_CONTRIBUTORS } from "@/application/recap/contributors";
import { updateItem } from "@/domain/item";
import { RECAP_DOMAIN_IDS, type RecapAchievement, type RecapDomainId } from "@/domain/recap";
import { makeItem } from "../../helpers/item-repository.contract";
import { createRecapTestDeps, InMemoryFitnessWorkoutRepository } from "../recap/recap-fixtures";

const RANGE = { startDate: "2026-03-01", endDate: "2026-03-31", timeZone: "Europe/Paris" };

function event(domainId: RecapDomainId, occurredOn = "2026-03-10"): RecapAchievement {
  return { domainId, occurredOn, sortInstant: `${occurredOn}T12:00:00.000Z`, title: domainId };
}

function fakeContributor(domainId: RecapDomainId, rows: RecapAchievement[]) {
  const collectAchievements = vi.fn(async () => rows);
  const contributor: DomainRecapContributor = { domainId, collectAchievements };
  return { contributor, collectAchievements };
}

describe("DomainEventsQuery", () => {
  it("is built over every récap contributor by default", async () => {
    const deps = createRecapTestDeps();
    const book = updateItem(makeItem({ type: "book", status: "read", title: "L'Anomalie" }), {
      fieldsUpdatedAt: { read: "2026-03-04T10:00:00.000Z" },
    });
    const recipe = updateItem(makeItem({ type: "recipe", title: "Tarte tatin" }), {
      cookedDates: ["2026-03-08"],
    });
    await deps.items.put(book, { enqueue: false });
    await deps.items.put(recipe, { enqueue: false });
    const workouts = new InMemoryFitnessWorkoutRepository();
    workouts.seed([
      {
        id: "00000000-0000-4000-8000-0000000000aa",
        status: "completed",
        calendarDate: "2026-03-12",
        sessionTemplateId: null,
        scheduledSessionId: null,
        title: "Course du dimanche",
        startedAt: "2026-03-12T08:00:00.000Z",
        completedAt: "2026-03-12T09:00:00.000Z",
        catalogVersion: 1,
        loggedExercises: [],
        recovery: null,
        deletedAt: null,
        fieldsUpdatedAt: {},
      },
    ]);

    const events = await createDomainEventsQuery({ ...deps, fitnessWorkouts: workouts }).list(
      RANGE,
    );

    expect(events.map((row) => [row.domainId, row.title]).sort()).toEqual([
      ["book", "L'Anomalie"],
      ["fitness", "Course du dimanche"],
      ["recipe", "Tarte tatin"],
    ]);
    expect(RECAP_CONTRIBUTORS.map((c) => c.domainId)).toEqual(
      expect.arrayContaining([...RECAP_DOMAIN_IDS]),
    );
  });

  it("passes the range and the deps to each contributor and flattens their lines", async () => {
    const deps = createRecapTestDeps();
    const books = fakeContributor("book", [event("book"), event("book", "2026-03-20")]);
    const movies = fakeContributor("movie", [event("movie")]);

    const events = await createDomainEventsQuery(deps, [
      books.contributor,
      movies.contributor,
    ]).list(RANGE);

    expect(events).toHaveLength(3);
    expect(books.collectAchievements).toHaveBeenCalledWith(deps, RANGE);
    expect(movies.collectAchievements).toHaveBeenCalledWith(deps, RANGE);
  });

  it("only runs the contributors of the requested domains", async () => {
    const books = fakeContributor("book", [event("book")]);
    const movies = fakeContributor("movie", [event("movie")]);
    const tracks = fakeContributor("music_track", [event("music_track")]);
    const practice = fakeContributor("music_track", [event("music_track", "2026-03-11")]);
    const query = createDomainEventsQuery(createRecapTestDeps(), [
      books.contributor,
      movies.contributor,
      tracks.contributor,
      practice.contributor,
    ]);

    const events = await query.list(RANGE, ["music_track", "book"]);

    expect(events.map((row) => row.domainId).sort()).toEqual([
      "book",
      "music_track",
      "music_track",
    ]);
    expect(movies.collectAchievements).not.toHaveBeenCalled();
  });

  it("returns nothing, without reading, for an empty domain list", async () => {
    const books = fakeContributor("book", [event("book")]);
    const events = await createDomainEventsQuery(createRecapTestDeps(), [books.contributor]).list(
      RANGE,
      [],
    );
    expect(events).toEqual([]);
    expect(books.collectAchievements).not.toHaveBeenCalled();
  });

  it("drops lines a contributor reports for another domain", async () => {
    const odd = fakeContributor("book", [event("book"), event("movie")]);
    const events = await createDomainEventsQuery(createRecapTestDeps(), [odd.contributor]).list(
      RANGE,
      ["book"],
    );
    expect(events.map((row) => row.domainId)).toEqual(["book"]);
  });

  it("follows the source data: a book no longer read leaves the events", async () => {
    const deps = createRecapTestDeps();
    const read = updateItem(makeItem({ type: "book", status: "read" }), {
      fieldsUpdatedAt: { read: "2026-03-04T10:00:00.000Z" },
    });
    await deps.items.put(read, { enqueue: false });
    const query = createDomainEventsQuery(deps);
    expect(await query.list(RANGE, ["book"])).toHaveLength(1);

    await deps.items.put(updateItem(read, { status: "reading" }), { enqueue: false });
    expect(await query.list(RANGE, ["book"])).toHaveLength(0);
  });
});
