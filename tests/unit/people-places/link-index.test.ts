import { describe, expect, it } from "vitest";

import {
  createLinkView,
  linkedNeighbours,
  souvenirEdgeSource,
  type EntityRef,
  type LinkEdgeSource,
  type LinkedSummary,
} from "@/application/links/link-view";
import {
  achievementEdgeSource,
  achievementLinkEdges,
  entitySummary,
  itemEdgeSource,
  itemPeopleEdges,
} from "@/application/people-places/item-edges";
import { personGroups, placeGroups } from "@/application/people-places/person-groups";
import { mergedResolution } from "@/application/people-places/resolve-merged";
import type { Item } from "@/domain/item";
import type { Person } from "@/domain/person";
import type { Souvenir } from "@/domain/souvenir";
import { achievementWith, buildItem, buildPerson, buildPlace, souvenirWith } from "./fixtures";

const noop = () => () => undefined;
const fixed = <T>(rows: T[]) => ({ list: async () => rows, subscribe: noop });

const camille = buildPerson({ name: "Camille" });
const cam = buildPerson({
  name: "Cam",
  mergedIntoId: camille.id,
  deletedAt: "2026-12-12T10:00:00.000Z",
});
const lea = buildPerson({ name: "Léa", deletedAt: "2026-12-12T10:00:00.000Z" });
const strasbourg = buildPlace({ name: "Strasbourg" });
const people = [camille, cam, lea];
const CAMILLE: EntityRef = { kind: "person", id: camille.id };

function viewOf(options: { items?: Item[]; souvenirs?: Souvenir[]; persons?: Person[] }) {
  const persons = options.persons ?? people;
  const byId = new Map([...persons, strasbourg].map((row) => [row.id, row]));
  const summaryOf = (row: { title: string }): LinkedSummary => ({
    title: row.title,
    date: null,
    excerpt: null,
    itemType: null,
  });
  return createLinkView({
    sources: [
      souvenirEdgeSource(fixed(options.souvenirs ?? [])),
      itemEdgeSource(fixed(options.items ?? [])),
    ],
    resolvers: {
      souvenir: async (id) => {
        const row = options.souvenirs?.find((souvenir) => souvenir.id === id);
        return row ? summaryOf(row) : undefined;
      },
      item: async (id) => {
        const row = options.items?.find((item) => item.id === id);
        return row ? { ...summaryOf(row), itemType: row.type } : undefined;
      },
      person: async (id) => {
        const row = byId.get(id);
        return row ? entitySummary(row) : undefined;
      },
      place: async (id) => {
        const row = byId.get(id);
        return row ? entitySummary(row) : undefined;
      },
    },
    canonical: async () => {
      const resolve = mergedResolution(persons);
      return (ref) =>
        ref.kind === "person" || ref.kind === "place" ? { ...ref, id: resolve(ref.id) } : ref;
    },
  });
}

describe("item edges (FR-009)", () => {
  it("reads links, the recommender and the loan (with its date) of live items", () => {
    const book = buildItem({
      type: "book",
      recommendedByPersonId: camille.id,
      loanedToPersonId: lea.id,
      loanedAt: "2026-11-08",
      links: [{ kind: "place", id: strasbourg.id }],
    });
    const gone = buildItem({ type: "movie", recommendedByPersonId: camille.id });
    gone.deletedAt = "2026-12-01T00:00:00.000Z";
    const from = { kind: "item" as const, id: book.id };
    expect(itemPeopleEdges([book, gone])).toEqual([
      { from, to: { kind: "place", id: strasbourg.id }, role: "linked" },
      { from, to: CAMILLE, role: "recommended_by" },
      { from, to: { kind: "person", id: lea.id }, role: "loaned_to", since: "2026-11-08" },
    ]);
  });

  it("reads only the people and places of réalisations", () => {
    const achievement = achievementWith({
      links: [
        { kind: "item", id: buildItem({ type: "book" }).id },
        { kind: "person", id: camille.id },
      ],
    });
    expect(achievementLinkEdges([achievement])).toEqual([
      { from: { kind: "achievement", id: achievement.id }, to: CAMILLE, role: "linked" },
    ]);
  });

  it("keeps one entry per (neighbour, role)", () => {
    const item: EntityRef = { kind: "item", id: "i" };
    expect(
      linkedNeighbours(CAMILLE, [
        { from: item, to: CAMILLE, role: "recommended_by" },
        { from: item, to: CAMILLE, role: "linked" },
        { from: item, to: CAMILLE, role: "linked" },
      ]),
    ).toEqual([
      { ref: item, direction: "incoming", role: "recommended_by" },
      { ref: item, direction: "incoming", role: "linked" },
    ]);
  });
});

describe("link view with people (FR-009, FR-011, FR-015, FR-017)", () => {
  it("shows a person's souvenirs and items by role, merged references included", async () => {
    const dinner = souvenirWith({
      title: "Dîner",
      links: [{ kind: "person", id: cam.id }],
    });
    const book = buildItem({
      type: "book",
      title: "L'Anomalie",
      recommendedByPersonId: camille.id,
    });
    const lent = buildItem({
      type: "book",
      title: "Le Bleu",
      loanedToPersonId: cam.id,
      loanedAt: "2026-11-08",
    });
    const view = viewOf({ items: [book, lent], souvenirs: [dinner] });
    const groups = await view.linkedTo(CAMILLE);
    const entries = groups.flatMap((group) => group.entries);
    expect(entries.map((entry) => [entry.ref.kind, entry.summary?.title, entry.role])).toEqual([
      ["souvenir", "Dîner", undefined],
      ["item", "L'Anomalie", "recommended_by"],
      ["item", "Le Bleu", "loaned_to"],
    ]);
    expect(entries[2]!.since).toBe("2026-11-08");
    // Cam's own page (a merged person) shows nothing of its own: everything is on Camille.
    expect(await view.linkedTo({ kind: "person", id: cam.id })).toEqual(groups);
  });

  it("on an item, a deleted person keeps its name and a role label", async () => {
    const book = buildItem({
      type: "book",
      loanedToPersonId: lea.id,
      loanedAt: "2026-11-08",
      links: [{ kind: "person", id: "9e750000-0000-4000-8000-0000000000ff" }],
    });
    const view = viewOf({ items: [book] });
    const [group] = await view.linkedTo({ kind: "item", id: book.id });
    expect(group!.kind).toBe("person");
    expect(
      group!.entries.map((entry) => [
        entry.summary?.title ?? null,
        entry.summary?.deleted,
        entry.role,
      ]),
    ).toEqual([
      ["Léa", true, "loaned_to"],
      [null, undefined, "linked"],
    ]);
  });

  it("groups a person page: souvenirs, recommended, lent, linked, réalisations", async () => {
    const dinner = souvenirWith({ title: "Dîner", links: [{ kind: "person", id: camille.id }] });
    const items = [
      buildItem({ type: "book", recommendedByPersonId: camille.id }),
      buildItem({ type: "book", loanedToPersonId: camille.id, loanedAt: "2026-11-08" }),
      buildItem({ type: "recipe", links: [{ kind: "person", id: camille.id }] }),
    ];
    const groups = await viewOf({ items, souvenirs: [dinner] }).linkedTo(CAMILLE);
    expect(personGroups(groups).map((group) => [group.id, group.entries.length])).toEqual([
      ["souvenir", 1],
      ["recommended_by", 1],
      ["loaned_to", 1],
      ["linked", 1],
    ]);
    expect(placeGroups(groups).map((group) => group.id)).toEqual(["souvenir", "linked"]);
  });

  it("serves 3 000 items and 1 000 souvenirs in under 200 ms (SC-003)", async () => {
    const persons = Array.from({ length: 200 }, (_, index) => buildPerson({ name: `P${index}` }));
    const items = Array.from({ length: 3000 }, (_, index) =>
      buildItem({
        type: "book",
        recommendedByPersonId: persons[index % 200]!.id,
        links: [{ kind: "person", id: persons[(index + 1) % 200]!.id }],
      }),
    );
    const souvenirs = Array.from({ length: 1000 }, (_, index) =>
      souvenirWith({ links: [{ kind: "person", id: persons[index % 200]!.id }] }),
    );
    const view = viewOf({ items, souvenirs, persons });
    const started = performance.now();
    await view.linkedTo({ kind: "person", id: persons[7]!.id });
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe("edge sources subscribe to their stores", () => {
  it("passes the subscription through", () => {
    let subscribed = 0;
    const source: LinkEdgeSource = achievementEdgeSource({
      list: async () => [],
      subscribe: () => {
        subscribed += 1;
        return () => undefined;
      },
    });
    source.subscribe(() => undefined);
    expect(subscribed).toBe(1);
  });
});
