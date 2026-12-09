import { describe, expect, it } from "vitest";

import {
  createLinkView,
  firstWords,
  groupLinkedEntries,
  itemSummary,
  linkedNeighbours,
  plantSummary,
  resolverFrom,
  souvenirEdgeSource,
  souvenirLinkEdges,
  souvenirSummary,
  workoutSummary,
  type EntityRef,
  type LinkedEntry,
  type LinkEdgeSource,
} from "@/application/links/link-view";
import { newItem, type Item } from "@/domain/item";
import type { Souvenir } from "@/domain/souvenir";
import type { Plant } from "@/domain/plant";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { buildSouvenir } from "../memories-growth/fixtures";

const BOOK_ID = "b0000000-0000-4000-8000-000000000001";
const FILM_ID = "b0000000-0000-4000-8000-000000000002";
const PLANT_ID = "c0000000-0000-4000-8000-000000000001";
const WORKOUT_ID = "d0000000-0000-4000-8000-000000000001";
const BOOK: EntityRef = { kind: "item", id: BOOK_ID };

function souvenir(id: string, overrides: Partial<Souvenir> = {}): Souvenir {
  return buildSouvenir({ id, ...overrides });
}

function book(overrides: Partial<Item> = {}): Item {
  return newItem({
    id: BOOK_ID,
    type: "book",
    title: "L'Anomalie",
    createdAt: "2026-10-01T09:00:00.000Z",
    status: "read",
    ...overrides,
  });
}

function storeOf<T extends { id: string; deletedAt: string | null }>(rows: T[]) {
  const listeners = new Set<() => void>();
  return {
    rows,
    async get(id: string) {
      return rows.find((row) => row.id === id);
    },
    async list(includeDeleted = false) {
      return includeDeleted ? rows : rows.filter((row) => row.deletedAt === null);
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit() {
      for (const listener of listeners) listener();
    },
  };
}

const S1 = "a1111111-2222-4333-8444-000000000001";
const S2 = "a1111111-2222-4333-8444-000000000002";
const S3 = "a1111111-2222-4333-8444-000000000003";

describe("souvenirLinkEdges", () => {
  it("turns each souvenir link into an edge from the souvenir and skips deleted souvenirs", () => {
    const edges = souvenirLinkEdges([
      souvenir(S1, {
        links: [
          { kind: "item", id: BOOK_ID },
          { kind: "plant", id: PLANT_ID },
        ],
      }),
      souvenir(S2, {
        links: [{ kind: "item", id: BOOK_ID }],
        deletedAt: "2026-11-02T10:00:00.000Z",
      }),
    ]);
    expect(edges).toEqual([
      { from: { kind: "souvenir", id: S1 }, to: { kind: "item", id: BOOK_ID } },
      { from: { kind: "souvenir", id: S1 }, to: { kind: "plant", id: PLANT_ID } },
    ]);
  });
});

describe("linkedNeighbours", () => {
  const edges = souvenirLinkEdges([
    souvenir(S1, {
      links: [
        { kind: "item", id: BOOK_ID },
        { kind: "item", id: FILM_ID },
      ],
    }),
    souvenir(S2, {
      links: [
        { kind: "item", id: BOOK_ID },
        { kind: "item", id: BOOK_ID },
      ],
    }),
  ]);

  it("lists souvenirs linking to an item as incoming backlinks, once each", () => {
    expect(linkedNeighbours(BOOK, edges)).toEqual([
      { ref: { kind: "souvenir", id: S1 }, direction: "incoming" },
      { ref: { kind: "souvenir", id: S2 }, direction: "incoming" },
    ]);
  });

  it("lists a souvenir's own links as outgoing", () => {
    expect(linkedNeighbours({ kind: "souvenir", id: S1 }, edges)).toEqual([
      { ref: { kind: "item", id: BOOK_ID }, direction: "outgoing" },
      { ref: { kind: "item", id: FILM_ID }, direction: "outgoing" },
    ]);
  });

  it("ignores self links", () => {
    const self = [{ from: BOOK, to: BOOK }];
    expect(linkedNeighbours(BOOK, self)).toEqual([]);
  });
});

describe("groupLinkedEntries", () => {
  const entry = (
    kind: EntityRef["kind"],
    id: string,
    date: string | null,
    missing = false,
  ): LinkedEntry => ({
    ref: { kind, id },
    direction: "incoming",
    summary: missing ? null : { title: id, date, excerpt: null, itemType: null },
  });

  it("groups by kind in display order, newest first, dangling entries last", () => {
    const groups = groupLinkedEntries([
      entry("plant", "p1", null),
      entry("souvenir", "old", "2024-06-01"),
      entry("souvenir", "gone", null, true),
      entry("souvenir", "new", "2026-11-08"),
      entry("item", "i1", "2026-01-01T00:00:00.000Z"),
      entry("souvenir", "undated", null),
    ]);
    expect(groups.map((group) => group.kind)).toEqual(["souvenir", "item", "plant"]);
    expect(groups[0]!.entries.map((e) => e.ref.id)).toEqual(["new", "old", "undated", "gone"]);
  });

  it("returns no group when nothing is linked", () => {
    expect(groupLinkedEntries([])).toEqual([]);
  });
});

describe("firstWords", () => {
  it("keeps short text and trims whitespace", () => {
    expect(firstWords("  Lu d'une traite face à l'océan.  ")).toBe(
      "Lu d'une traite face à l'océan.",
    );
  });

  it("cuts long text on a word boundary with an ellipsis", () => {
    const text =
      "Un week-end entier à lire sur la plage de la Côte des Basques pendant que le vent soufflait";
    const result = firstWords(text, 40)!;
    expect(result.endsWith("…")).toBe(true);
    expect(result.length).toBeLessThanOrEqual(41);
    expect(text.startsWith(result.slice(0, -1))).toBe(true);
  });

  it("collapses line breaks and returns null for empty text", () => {
    expect(firstWords("Première ligne\n\nseconde")).toBe("Première ligne seconde");
    expect(firstWords("   ")).toBeNull();
    expect(firstWords(null)).toBeNull();
  });
});

describe("summaries", () => {
  it("summarises a souvenir with its date and first words", () => {
    expect(
      souvenirSummary(souvenir(S1, { title: "Week-end à Biarritz", body: "Lu d'une traite." })),
    ).toEqual({
      title: "Week-end à Biarritz",
      date: "2026-11-08",
      excerpt: "Lu d'une traite.",
      itemType: null,
    });
  });

  it("summarises an item, a workout and a plant", () => {
    expect(itemSummary(book())).toEqual({
      title: "L'Anomalie",
      date: "2026-10-01T09:00:00.000Z",
      excerpt: null,
      itemType: "book",
    });
    expect(
      workoutSummary({ title: "Haut du corps", calendarDate: "2026-11-03" } as FitnessWorkoutLog),
    ).toEqual({ title: "Haut du corps", date: "2026-11-03", excerpt: null, itemType: null });
    expect(plantSummary({ title: "Monstera" } as Plant)).toEqual({
      title: "Monstera",
      date: null,
      excerpt: null,
      itemType: null,
    });
  });
});

describe("createLinkView", () => {
  it("projects souvenir backlinks on an item, newest first, from the souvenir store", async () => {
    const souvenirs = storeOf([
      souvenir(S1, {
        title: "Ancien",
        occurredOn: "2025-07-14",
        links: [BOOK] as Souvenir["links"],
      }),
      souvenir(S2, {
        title: "Récent",
        occurredOn: "2026-11-08",
        links: [BOOK] as Souvenir["links"],
      }),
      souvenir(S3, { title: "Ailleurs", links: [{ kind: "item", id: FILM_ID }] }),
    ]);
    const view = createLinkView({
      sources: [souvenirEdgeSource(souvenirs)],
      resolvers: { souvenir: resolverFrom(souvenirs.get, souvenirSummary) },
    });

    const groups = await view.linkedTo(BOOK);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.kind).toBe("souvenir");
    expect(groups[0]!.entries.map((e) => e.summary?.title)).toEqual(["Récent", "Ancien"]);
  });

  it("marks outgoing links to deleted or unknown targets as missing", async () => {
    const items = storeOf([{ ...book(), deletedAt: "2026-11-05T10:00:00.000Z" }]);
    const souvenirs = storeOf([
      souvenir(S1, {
        links: [
          { kind: "item", id: BOOK_ID },
          { kind: "item", id: FILM_ID },
          { kind: "fitness_workout", id: WORKOUT_ID },
        ],
      }),
    ]);
    const workouts = storeOf([
      { id: WORKOUT_ID, title: "Course", calendarDate: "2026-11-01", deletedAt: null },
    ]);
    const view = createLinkView({
      sources: [souvenirEdgeSource(souvenirs)],
      resolvers: {
        item: resolverFrom(items.get, itemSummary),
        fitness_workout: resolverFrom(workouts.get, (w) =>
          workoutSummary(w as unknown as FitnessWorkoutLog),
        ),
      },
    });

    const groups = await view.linkedTo({ kind: "souvenir", id: S1 });
    expect(groups.map((group) => group.kind)).toEqual(["item", "fitness_workout"]);
    expect(groups[0]!.entries.map((e) => [e.ref.id, e.summary])).toEqual([
      [BOOK_ID, null],
      [FILM_ID, null],
    ]);
    expect(groups[1]!.entries[0]!.summary?.title).toBe("Course");
  });

  it("resolves one entity, null when deleted or of a kind it cannot resolve", async () => {
    const items = storeOf([
      book(),
      { ...book({ id: FILM_ID }), deletedAt: "2026-11-05T10:00:00.000Z" },
    ]);
    const view = createLinkView({
      sources: [],
      resolvers: { item: resolverFrom(items.get, itemSummary) },
    });
    expect((await view.resolve(BOOK))?.title).toBe("L'Anomalie");
    expect(await view.resolve({ kind: "item", id: FILM_ID })).toBeNull();
    expect(await view.resolve({ kind: "plant", id: PLANT_ID })).toBeNull();
  });

  it("skips kinds it cannot resolve yet (017 people and places before their stores exist)", async () => {
    const source: LinkEdgeSource = {
      edges: async () => [{ from: { kind: "person", id: "p1" }, to: BOOK }],
      subscribe: () => () => undefined,
    };
    const view = createLinkView({ sources: [source], resolvers: {} });
    expect(await view.linkedTo(BOOK)).toEqual([]);
  });

  it("merges several edge sources and notifies subscribers of any source or watched store", async () => {
    const souvenirs = storeOf([souvenir(S1, { links: [{ kind: "item", id: BOOK_ID }] })]);
    const extra: LinkEdgeSource = {
      edges: async () => [{ from: BOOK, to: { kind: "souvenir", id: S2 } }],
      subscribe: () => () => undefined,
    };
    const other = storeOf<{ id: string; deletedAt: null }>([]);
    const view = createLinkView({
      sources: [souvenirEdgeSource(souvenirs), extra],
      resolvers: {
        souvenir: async (id) => ({ title: id, date: null, excerpt: null, itemType: null }),
      },
      watch: [other.subscribe],
    });

    const groups = await view.linkedTo(BOOK);
    expect(groups[0]!.entries.map((e) => [e.ref.id, e.direction])).toEqual([
      [S1, "incoming"],
      [S2, "outgoing"],
    ]);

    let calls = 0;
    const unsubscribe = view.subscribe(() => {
      calls += 1;
    });
    souvenirs.emit();
    other.emit();
    expect(calls).toBe(2);
    unsubscribe();
    souvenirs.emit();
    expect(calls).toBe(2);
  });
});
