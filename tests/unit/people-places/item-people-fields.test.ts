import { describe, expect, it } from "vitest";

import { validateLoanPair, loanReturnPatch } from "@/application/books/book-pause-lending";
import { ITEM_LINKS_MAX } from "@/domain/entity-link";
import {
  itemToWire,
  itemWireSchema,
  newItem,
  updateItem,
  wireToItem,
  withPeopleFieldDefaults,
  type Item,
  type ItemType,
} from "@/domain/item";
import { merge } from "@/domain/merge";
import { buildItem, nextId, stamp, DEVICE_B, CREATED } from "./fixtures";

const PERSON = "9e750000-0000-4000-8000-000000000001";
const PLACE = "91ace000-0000-4000-8000-000000000001";

const personLink = (id = PERSON) => ({ kind: "person" as const, id });
const placeLink = (id = PLACE) => ({ kind: "place" as const, id });

describe("item role fields and links (FR-005, FR-006)", () => {
  it("defaults the three fields to null", () => {
    const book = buildItem({ type: "book" });
    expect(book).toMatchObject({
      recommendedByPersonId: null,
      loanedToPersonId: null,
      links: null,
    });
  });

  it.each<ItemType>(["book", "movie", "music_artist", "music_track"])(
    "%s may name who recommended it",
    (type) => {
      const extra = type === "music_track" ? { artist: "Feu! Chatterton" } : {};
      const item = buildItem({ type, ...extra, recommendedByPersonId: PERSON });
      expect(item.recommendedByPersonId).toBe(PERSON);
    },
  );

  it.each<ItemType>(["shopping", "recipe", "idea"])("%s has no recommender", (type) => {
    const extra = type === "idea" ? { notes: "Une idée" } : {};
    expect(() => buildItem({ type, ...extra, recommendedByPersonId: PERSON })).toThrow();
  });

  it("only books are lent to a person", () => {
    expect(buildItem({ type: "book", loanedToPersonId: PERSON }).loanedToPersonId).toBe(PERSON);
    expect(() => buildItem({ type: "movie", loanedToPersonId: PERSON })).toThrow();
  });

  it.each<ItemType>(["book", "movie", "recipe", "music_artist", "music_track"])(
    "%s may link people and places",
    (type) => {
      const extra = type === "music_track" ? { artist: "Feu! Chatterton" } : {};
      const item = buildItem({ type, ...extra, links: [personLink(), placeLink()] });
      expect(item.links).toEqual([personLink(), placeLink()]);
    },
  );

  it("never links shopping items or ideas (021 FR-064)", () => {
    expect(() => buildItem({ type: "shopping", links: [personLink()] })).toThrow();
    expect(() => buildItem({ type: "idea", notes: "Une idée", links: [personLink()] })).toThrow();
  });

  it("links people and places only, at most 20, each once", () => {
    const twenty = Array.from({ length: ITEM_LINKS_MAX }, () => personLink(nextId()));
    expect(buildItem({ type: "book", links: twenty }).links).toHaveLength(20);
    expect(() => buildItem({ type: "book", links: [...twenty, personLink(nextId())] })).toThrow();
    expect(() => buildItem({ type: "book", links: [personLink(), personLink()] })).toThrow();
    expect(() =>
      buildItem({ type: "book", links: [{ kind: "item", id: PERSON } as never] }),
    ).toThrow();
    expect(() => buildItem({ type: "book", links: [{ kind: "person", id: "x" }] })).toThrow();
  });

  it("an empty links list is stored as null", () => {
    expect(buildItem({ type: "book", links: [] }).links).toBeNull();
  });
});

describe("the loan pair (002) with a person", () => {
  it("a loan date needs a person or the legacy text", () => {
    expect(validateLoanPair(null, "2026-11-08")).not.toBeNull();
    expect(validateLoanPair("Léa", "2026-11-08")).toBeNull();
    expect(validateLoanPair(null, "2026-11-08", PERSON)).toBeNull();
    expect(
      buildItem({ type: "book", loanedToPersonId: PERSON, loanedAt: "2026-11-08" }),
    ).toMatchObject({
      loanedAt: "2026-11-08",
    });
    expect(() => buildItem({ type: "book", loanedAt: "2026-11-08" })).toThrow();
  });

  it("returning a book clears the person, the legacy text and the date", () => {
    expect(loanReturnPatch()).toEqual({ loanedTo: null, loanedToPersonId: null, loanedAt: null });
    const lent = buildItem({ type: "book", loanedToPersonId: PERSON, loanedAt: "2026-11-08" });
    expect(updateItem(lent, loanReturnPatch())).toMatchObject({
      loanedToPersonId: null,
      loanedAt: null,
    });
  });
});

describe("wire and merge of the three fields", () => {
  it("round-trips through the wire", () => {
    const book = buildItem({
      type: "book",
      recommendedByPersonId: PERSON,
      loanedToPersonId: PERSON,
      loanedAt: "2026-11-08",
      links: [placeLink()],
    });
    const wire = itemToWire(book);
    expect(wire).toMatchObject({
      recommended_by_person_id: PERSON,
      loaned_to_person_id: PERSON,
      links: [placeLink()],
    });
    expect(itemWireSchema.safeParse(wire).success).toBe(true);
    expect(wireToItem(wire)).toEqual(book);
  });

  it("reads a row whose new keys are absent (server omits them while null)", () => {
    const wire = itemToWire(buildItem({ type: "book" })) as Record<string, unknown>;
    delete wire.recommended_by_person_id;
    delete wire.loaned_to_person_id;
    delete wire.links;
    const parsed = itemWireSchema.parse(wire);
    expect(wireToItem(parsed)).toMatchObject({
      recommendedByPersonId: null,
      loanedToPersonId: null,
      links: null,
    });
  });

  it("refuses the fields on the wire where the type does not hold them", () => {
    const shopping = itemToWire(
      newItem({ id: nextId(), type: "shopping", title: "Lait", createdAt: CREATED }),
    );
    expect(itemWireSchema.safeParse({ ...shopping, links: [personLink()] }).success).toBe(false);
    expect(
      itemWireSchema.safeParse({ ...shopping, recommended_by_person_id: PERSON }).success,
    ).toBe(false);
  });

  it("merges each field by its own stamp", () => {
    const base = itemToWire(buildItem({ type: "book" }));
    const here = {
      ...base,
      recommended_by_person_id: PERSON,
      fields_updated_at: { recommended_by_person_id: stamp(2000) },
    };
    const there = {
      ...base,
      links: [placeLink()],
      recommended_by_person_id: null,
      fields_updated_at: {
        recommended_by_person_id: stamp(1000, DEVICE_B),
        links: stamp(3000, DEVICE_B),
      },
    };
    for (const merged of [merge(here, there), merge(there, here)]) {
      expect(merged.recommended_by_person_id).toBe(PERSON);
      expect(merged.links).toEqual([placeLink()]);
    }
  });
});

describe("withPeopleFieldDefaults (rows stored before 017)", () => {
  it("reads missing people fields as null and leaves complete rows as they are", () => {
    const item = newItem({
      id: "17e30000-0000-4000-8000-0000000000f1",
      type: "book",
      title: "B",
      createdAt: "2026-11-01T10:00:00.000Z",
    });
    const old: Record<string, unknown> = { ...item };
    for (const key of ["recommendedByPersonId", "loanedToPersonId", "links"]) delete old[key];
    expect(withPeopleFieldDefaults(old as Item)).toMatchObject({
      recommendedByPersonId: null,
      loanedToPersonId: null,
      links: null,
    });
    expect(withPeopleFieldDefaults(item)).toBe(item);
  });
});
