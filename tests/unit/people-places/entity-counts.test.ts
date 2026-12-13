import { describe, expect, it } from "vitest";

import {
  entityCounts,
  NO_COUNTS,
  type EntityCounts,
} from "@/application/people-places/entity-counts";
import { buildItem, buildPerson, buildPlace, souvenirWith } from "./fixtures";

const identity = (id: string): string => id;

describe("entityCounts (017 lists: « 3 souvenirs · 2 conseils · 1 prêt »)", () => {
  it("counts souvenirs, recommendations, loans and simple links per person", () => {
    const camille = buildPerson();
    const strasbourg = buildPlace();
    const souvenirs = [
      souvenirWith({ links: [{ kind: "person", id: camille.id }] }),
      souvenirWith({
        links: [
          { kind: "person", id: camille.id },
          { kind: "place", id: strasbourg.id },
        ],
      }),
    ];
    const items = [
      buildItem({ type: "book", recommendedByPersonId: camille.id }),
      buildItem({ type: "movie", recommendedByPersonId: camille.id }),
      buildItem({ type: "book", loanedToPersonId: camille.id, loanedAt: "2026-11-08" }),
      buildItem({
        type: "recipe",
        links: [
          { kind: "person", id: camille.id },
          { kind: "place", id: strasbourg.id },
        ],
      }),
    ];

    const counts = entityCounts({ souvenirs, items, canonical: identity });

    expect(counts.get(`person:${camille.id}`)).toEqual<EntityCounts>({
      souvenirs: 2,
      recommended: 2,
      loans: 1,
      links: 1,
    });
    expect(counts.get(`place:${strasbourg.id}`)).toEqual<EntityCounts>({
      souvenirs: 1,
      recommended: 0,
      loans: 0,
      links: 1,
    });
  });

  it("leaves deleted souvenirs and items out", () => {
    const camille = buildPerson();
    const counts = entityCounts({
      souvenirs: [
        souvenirWith({
          links: [{ kind: "person", id: camille.id }],
          deletedAt: "2026-11-09T00:00:00Z",
        }),
      ],
      items: [
        {
          ...buildItem({ type: "book", recommendedByPersonId: camille.id }),
          deletedAt: "2026-11-09T00:00:00Z",
        },
      ],
      canonical: identity,
    });
    expect(counts.get(`person:${camille.id}`) ?? NO_COUNTS).toEqual(NO_COUNTS);
  });

  it("credits a merged person's links to the survivor", () => {
    const cam = buildPerson({ name: "Cam" });
    const camille = buildPerson();
    const canonical = (id: string) => (id === cam.id ? camille.id : id);
    const counts = entityCounts({
      souvenirs: [souvenirWith({ links: [{ kind: "person", id: cam.id }] })],
      items: [buildItem({ type: "book", recommendedByPersonId: camille.id })],
      canonical,
    });
    expect(counts.get(`person:${camille.id}`)).toMatchObject({ souvenirs: 1, recommended: 1 });
    expect(counts.has(`person:${cam.id}`)).toBe(false);
  });

  it("counts an item once per role, and a simple link of a role holder apart", () => {
    const camille = buildPerson();
    const counts = entityCounts({
      souvenirs: [],
      items: [
        buildItem({
          type: "book",
          recommendedByPersonId: camille.id,
          loanedToPersonId: camille.id,
          loanedAt: "2026-11-08",
        }),
      ],
      canonical: identity,
    });
    expect(counts.get(`person:${camille.id}`)).toEqual({
      souvenirs: 0,
      recommended: 1,
      loans: 1,
      links: 0,
    });
  });
});
