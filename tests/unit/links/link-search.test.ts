import { describe, expect, it } from "vitest";

import { createLinkSearch } from "@/application/links/link-search";
import {
  applySouvenirSelection,
  diffSelection,
  souvenirLinkActionsFrom,
  toSouvenirLink,
} from "@/application/links/souvenir-link-actions";
import { newItem, type Item } from "@/domain/item";
import type { Plant } from "@/domain/plant";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { SouvenirLink } from "@/domain/memories-growth-shared";
import { buildSouvenir } from "../memories-growth/fixtures";

const id = (n: number) => `a1111111-2222-4333-8444-${String(n).padStart(12, "0")}`;

function item(n: number, overrides: Partial<Item> & Pick<Item, "type" | "title">): Item {
  return {
    ...newItem({ id: id(n), createdAt: `2026-0${n}-01T10:00:00.000Z`, ...overrides }),
    deletedAt: overrides.deletedAt ?? null,
  };
}

const souvenirs = [
  buildSouvenir({
    id: id(1),
    title: "Week-end à Biarritz",
    occurredOn: "2026-08-15",
    place: "Côte des Basques",
  }),
  buildSouvenir({ id: id(2), title: "Concert au Zénith", occurredOn: "2026-11-08" }),
  buildSouvenir({ id: id(3), title: "Supprimé", deletedAt: "2026-11-09T10:00:00.000Z" }),
];

const items = [
  item(1, { type: "book", title: "L'Anomalie", author: "Hervé Le Tellier" }),
  item(2, { type: "movie", title: "Anatomie d'une chute", director: "Justine Triet" }),
  item(3, { type: "shopping", title: "Lait" }),
  item(4, { type: "book", title: "Ancien", deletedAt: "2026-05-01T00:00:00.000Z" }),
];

const search = createLinkSearch({
  souvenirs: { list: async () => souvenirs.filter((s) => s.deletedAt === null) },
  items: { query: async () => items },
  plants: {
    list: async () => [
      { id: id(7), title: "Monstera", deletedAt: null } as Plant,
      { id: id(8), title: "Basilic", deletedAt: "2026-01-01T00:00:00.000Z" } as Plant,
    ],
  },
  workouts: {
    list: async () => [
      {
        id: id(9),
        title: "Course du dimanche",
        calendarDate: "2026-11-01",
        deletedAt: null,
      } as FitnessWorkoutLog,
    ],
  },
});

describe("createLinkSearch", () => {
  it("lists the most recent souvenirs for an empty query", async () => {
    const results = await search.search("", ["souvenir"]);
    expect(results.map((r) => r.summary.title)).toEqual([
      "Concert au Zénith",
      "Week-end à Biarritz",
    ]);
    expect(results[0]!.ref).toEqual({ kind: "souvenir", id: id(2) });
  });

  it("matches souvenirs by title or place, ignoring accents and case", async () => {
    expect((await search.search("zenith", ["souvenir"])).map((r) => r.ref.id)).toEqual([id(2)]);
    expect((await search.search("basques", ["souvenir"])).map((r) => r.ref.id)).toEqual([id(1)]);
  });

  it("searches items by title or creator, never shopping or deleted items", async () => {
    expect((await search.search("tellier", ["item"])).map((r) => r.summary.title)).toEqual([
      "L'Anomalie",
    ]);
    const all = await search.search("", ["item"]);
    expect(all.map((r) => r.summary.title)).toEqual(["Anatomie d'une chute", "L'Anomalie"]);
    expect(all[0]!.summary.itemType).toBe("movie");
  });

  it("covers plants and workouts and respects the limit", async () => {
    const results = await search.search("", ["plant", "fitness_workout", "souvenir"], { limit: 2 });
    expect(results).toHaveLength(2);
    expect((await search.search("monstera", ["plant"])).map((r) => r.ref.kind)).toEqual(["plant"]);
    expect((await search.search("course", ["fitness_workout"]))[0]!.summary.date).toBe(
      "2026-11-01",
    );
  });

  it("returns nothing for kinds without a store", async () => {
    expect(await search.search("", ["person", "place"])).toEqual([]);
    expect(
      await createLinkSearch({}).search("", ["souvenir", "item", "plant", "fitness_workout"]),
    ).toEqual([]);
  });
});

describe("souvenir link actions helpers", () => {
  it("maps only souvenir-linkable kinds", () => {
    expect(toSouvenirLink({ kind: "item", id: id(1) })).toEqual({ kind: "item", id: id(1) });
    expect(toSouvenirLink({ kind: "plant", id: id(7) })).toEqual({ kind: "plant", id: id(7) });
    expect(toSouvenirLink({ kind: "souvenir", id: id(1) })).toBeNull();
    expect(toSouvenirLink({ kind: "person", id: id(1) })).toBeNull();
  });

  it("diffs a picker selection", () => {
    expect(diffSelection(["a", "b"], ["b", "c"])).toEqual({ added: ["c"], removed: ["a"] });
    expect(diffSelection([], [])).toEqual({ added: [], removed: [] });
  });

  it("links added souvenirs and unlinks removed ones for the target", async () => {
    const calls: string[] = [];
    const actions = {
      linkSouvenir: async (souvenirId: string, link: SouvenirLink) => {
        calls.push(`+${souvenirId}:${link.kind}:${link.id}`);
      },
      unlinkSouvenir: async (souvenirId: string, link: SouvenirLink) => {
        calls.push(`-${souvenirId}:${link.kind}:${link.id}`);
      },
    };
    await applySouvenirSelection(actions, { kind: "item", id: "book" }, ["s1", "s2"], ["s2", "s3"]);
    expect(calls).toEqual(["+s3:item:book", "-s1:item:book"]);
    await expect(
      applySouvenirSelection(actions, { kind: "souvenir", id: "x" }, [], ["s1"]),
    ).rejects.toThrow(/cannot link/);
  });

  it("adapts the 015 souvenir use cases to the write port", async () => {
    const calls: string[] = [];
    const actions = souvenirLinkActionsFrom({
      addSouvenirLink: async (souvenirId, link) => calls.push(`add ${souvenirId} ${link.id}`),
      removeSouvenirLink: async (souvenirId, link) => calls.push(`remove ${souvenirId} ${link.id}`),
    });
    await expect(actions.linkSouvenir("s1", { kind: "item", id: "book" })).resolves.toBeUndefined();
    await actions.unlinkSouvenir("s1", { kind: "item", id: "book" });
    expect(calls).toEqual(["add s1 book", "remove s1 book"]);
  });
});
