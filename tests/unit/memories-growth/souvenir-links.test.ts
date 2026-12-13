import { describe, expect, it } from "vitest";

import {
  isLinkableTarget,
  resolveSouvenirLinks,
  type SouvenirLinkTargets,
} from "@/application/memories-growth/souvenir-links";
import type { SouvenirLink } from "@/domain/souvenir";

const ID = {
  book: "11111111-2222-4333-8444-555555555555",
  deletedBook: "11111111-2222-4333-8444-666666666666",
  shopping: "33333333-2222-4333-8444-555555555555",
  workout: "55555555-2222-4333-8444-555555555555",
  plant: "44444444-2222-4333-8444-555555555555",
  unknown: "99999999-2222-4333-8444-555555555555",
};

const targets: SouvenirLinkTargets = {
  getItem: async (id) =>
    ({
      [ID.book]: { title: "L'Anomalie", type: "book" as const, deletedAt: null },
      [ID.deletedBook]: {
        title: "Oublié",
        type: "book" as const,
        deletedAt: "2026-11-01T00:00:00Z",
      },
      [ID.shopping]: { title: "Lait", type: "shopping" as const, deletedAt: null },
    })[id],
  getWorkout: async (id) =>
    id === ID.workout ? { title: "Course du dimanche", deletedAt: null } : undefined,
  getPlant: async (id) => (id === ID.plant ? { title: "Monstera", deletedAt: null } : undefined),
};

describe("souvenir links", () => {
  it("resolves titles and domains in order, and marks dangling targets missing", async () => {
    const links: SouvenirLink[] = [
      { kind: "plant", id: ID.plant },
      { kind: "item", id: ID.book },
      { kind: "fitness_workout", id: ID.workout },
      { kind: "item", id: ID.deletedBook },
      { kind: "item", id: ID.unknown },
      { kind: "item", id: ID.shopping },
      { kind: "plant", id: ID.unknown },
    ];
    const resolved = await resolveSouvenirLinks(links, targets);
    expect(resolved).toEqual([
      { link: links[0], state: "present", title: "Monstera", targetType: "plant" },
      { link: links[1], state: "present", title: "L'Anomalie", targetType: "book" },
      {
        link: links[2],
        state: "present",
        title: "Course du dimanche",
        targetType: "fitness_workout",
      },
      { link: links[3], state: "missing" },
      { link: links[4], state: "missing" },
      { link: links[5], state: "missing" },
      { link: links[6], state: "missing" },
    ]);
  });

  it("treats workouts and plants as missing when their lookup is not wired", async () => {
    const resolved = await resolveSouvenirLinks([{ kind: "fitness_workout", id: ID.workout }], {
      getItem: targets.getItem,
    });
    expect(resolved[0]!.state).toBe("missing");
  });

  it("refuses shopping items only", async () => {
    expect(await isLinkableTarget({ kind: "item", id: ID.shopping }, targets)).toBe(false);
    expect(await isLinkableTarget({ kind: "item", id: ID.book }, targets)).toBe(true);
    expect(await isLinkableTarget({ kind: "item", id: ID.unknown }, targets)).toBe(true);
    expect(await isLinkableTarget({ kind: "plant", id: ID.shopping }, targets)).toBe(true);
  });
});

describe("souvenir links to people and places (017)", () => {
  const CAMILLE = "9e750000-0000-4000-8000-000000000001";
  const CAM = "9e750000-0000-4000-8000-000000000002";
  const GONE = "9e750000-0000-4000-8000-000000000003";
  const PLACE = "91ace000-0000-4000-8000-000000000001";
  const withPeople: SouvenirLinkTargets = {
    ...targets,
    // Merges are followed by the lookup: « Cam » resolves to Camille.
    getPerson: async (id) =>
      ({
        [CAMILLE]: { id: CAMILLE, name: "Camille", deletedAt: null },
        [CAM]: { id: CAMILLE, name: "Camille", deletedAt: null },
        [GONE]: { id: GONE, name: "Léa", deletedAt: "2026-12-01T00:00:00Z" },
      })[id],
    getPlace: async (id) =>
      id === PLACE ? { id: PLACE, name: "Strasbourg", deletedAt: null } : undefined,
  };

  it("resolves names, follows merges and keeps a deleted name visible", async () => {
    const links: SouvenirLink[] = [
      { kind: "person", id: CAM },
      { kind: "place", id: PLACE },
      { kind: "person", id: GONE },
      { kind: "person", id: ID.unknown },
    ];
    expect(await resolveSouvenirLinks(links, withPeople)).toEqual([
      {
        link: links[0],
        state: "present",
        title: "Camille",
        targetType: "person",
        targetId: CAMILLE,
      },
      {
        link: links[1],
        state: "present",
        title: "Strasbourg",
        targetType: "place",
        targetId: PLACE,
      },
      {
        link: links[2],
        state: "present",
        title: "Léa",
        targetType: "person",
        targetId: GONE,
        deleted: true,
      },
      { link: links[3], state: "missing" },
    ]);
  });

  it("treats people and places as missing when the lookup is not wired", async () => {
    const resolved = await resolveSouvenirLinks([{ kind: "place", id: PLACE }], targets);
    expect(resolved[0]?.state).toBe("missing");
  });
});
