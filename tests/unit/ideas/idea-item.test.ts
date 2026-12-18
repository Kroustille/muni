import { describe, expect, it } from "vitest";

import {
  IDEA_STATUSES,
  ITEM_TYPES,
  TYPE_SPECIFIC_FIELDS,
  defaultStatus,
  itemToWire,
  itemWireSchema,
  newItem,
  statusesFor,
  updateItem,
  wireToItem,
  type Item,
  type ItemType,
  type ItemWire,
} from "@/domain/item";

import { buildIdea, TODAY } from "./fixtures";

/**
 * 021 FR-053, FR-054, FR-057 and contracts/ideas-sync-api.md « Tests »: the item type `idea`, its
 * statuses, its two resurfacing fields and the rules that keep foreign fields off it.
 */

const ID = "0f9d2c4e-5a1b-4c3d-9e8f-7a6b5c4d3e2f";
const CREATED = "2026-11-09T18:42:10.000Z";
const IDEA_FIELDS: readonly (keyof Item)[] = [
  "notes",
  "status",
  "resurfacedOn",
  "snoozedUntil",
  // 024: an idea's code project, its order and its realization day.
  "projectId",
  "projectRank",
  "realizedOn",
];

/** A value each type-specific field accepts on a type that allows it. */
const VALID_VALUES: Record<(typeof TYPE_SPECIFIC_FIELDS)[number], unknown> = {
  author: "Une autrice",
  status: "open",
  recommendedBy: "Sam",
  rating: 4,
  notes: "Texte",
  quantity: "2",
  ingredients: [{ quantity: "1", name: "œuf" }],
  steps: ["Cuire"],
  isbn: "9782070360024",
  synopsis: "Résumé",
  genres: ["roman"],
  publicationYear: 1942,
  publisher: "Gallimard",
  pageCount: 120,
  workId: "OL1W",
  tags: ["poche"],
  seriesName: "Série",
  seriesPosition: 1,
  pagesRead: 10,
  loanedTo: "Sam",
  loanedAt: "2026-01-02",
  mood: "joyeux",
  pace: "lent",
  franchiseId: "f1",
  franchiseName: "Saga",
  franchiseOrder: 1,
  watchedAt: "2026-01-02",
  episodeProgress: { S1E1: {} },
  nextEpisodeKey: "S1E2",
  streamingProviders: [{ name: "Arte" }],
  director: "Varda",
  cast: ["Une actrice"],
  imdbId: "tt0000001",
  releaseYear: 1962,
  catalogRating: 7.5,
  mediaKind: "film",
  artist: "Un groupe",
  album: "Un album",
  musicBrainzArtistId: "5b11f4ce-a62d-471e-81fc-a69a8278c7da",
  musicBrainzRecordingId: "5b11f4ce-a62d-471e-81fc-a69a8278c7da",
  spotifyUrl: "https://open.spotify.com/track/1",
  soundcloudUrl: "https://soundcloud.com/a/b",
  cookbookId: "11111111-1111-4111-8111-111111111111",
  sourcePage: "12",
  cookedDates: ["2026-01-02"],
  finishedOn: "2026-01-02",
  resurfacedOn: "2026-12-10",
  snoozedUntil: "2027-01-09",
  recommendedByPersonId: "9e750000-0000-4000-8000-000000000001",
  loanedToPersonId: "9e750000-0000-4000-8000-000000000001",
  links: [{ kind: "person", id: "9e750000-0000-4000-8000-000000000001" }],
  projectId: "c0de0000-0000-4000-8000-000000000024",
  projectRank: "a0",
  realizedOn: "2026-12-10",
  quantityHundredths: 200,
  quantityUnit: "kg",
  quantityNote: "bio",
};

function ideaWire(overrides: Partial<Record<keyof ItemWire, unknown>> = {}): unknown {
  return {
    ...itemToWire(
      newItem({
        id: ID,
        type: "idea",
        title: "Repeindre le banc",
        createdAt: CREATED,
        notes: "Repeindre le banc\nen bleu",
      }),
    ),
    ...overrides,
  };
}

const messagesOf = (value: unknown): string[] => {
  const result = itemWireSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

/** A minimal valid item of `type`. */
function itemOf(type: ItemType): Item {
  return newItem({
    id: ID,
    type,
    title: "Titre",
    createdAt: CREATED,
    ...(type === "music_track" ? { artist: "Un groupe" } : {}),
    ...(type === "idea" ? { notes: "Titre" } : {}),
  });
}

describe("item type idea (FR-053)", () => {
  it("is an item type with the statuses open, realized and archived", () => {
    expect(ITEM_TYPES).toContain("idea");
    expect(IDEA_STATUSES).toEqual(["open", "realized", "archived"]);
    expect(statusesFor("idea")).toEqual(["open", "realized", "archived"]);
    expect(defaultStatus("idea")).toBe("open");
  });

  it("accepts an idea with a non-blank text and opens it by default", () => {
    const idea = newItem({
      id: ID,
      type: "idea",
      title: "Repeindre le banc",
      createdAt: CREATED,
      notes: "Repeindre le banc\n\nen bleu",
    });
    expect(idea.status).toBe("open");
    expect(idea.notes).toBe("Repeindre le banc\n\nen bleu");
    expect(idea.resurfacedOn).toBeNull();
    expect(idea.snoozedUntil).toBeNull();
  });

  it.each([null, "", "   ", "\n\t \n"])("refuses the blank text %j", (notes) => {
    expect(() =>
      newItem({ id: ID, type: "idea", title: "Titre", createdAt: CREATED, notes }),
    ).toThrow();
    expect(messagesOf(ideaWire({ notes }))).toContain("notes must not be blank for type idea");
  });

  it.each(IDEA_STATUSES)("accepts the status %s", (status) => {
    expect(itemWireSchema.safeParse(ideaWire({ status })).success).toBe(true);
  });

  it("reads a null status as open", () => {
    expect(itemWireSchema.safeParse(ideaWire({ status: null })).success).toBe(true);
  });

  it.each(["read", "watched", "done", "to_listen"])("refuses the status %s", (status) => {
    expect(messagesOf(ideaWire({ status }))).toContain("invalid status for type idea");
  });

  it("refuses checked: true", () => {
    expect(messagesOf(ideaWire({ checked: true }))).toContain(
      "checked must be false outside shopping",
    );
  });

  it.each(TYPE_SPECIFIC_FIELDS.filter((field) => !IDEA_FIELDS.includes(field)))(
    "refuses the foreign field %s",
    (field) => {
      const idea = buildIdea();
      expect(() => updateItem(idea, { [field]: VALID_VALUES[field] })).toThrow(
        `${field} must be null for type idea`,
      );
    },
  );

  it("never ties the title to the text in the schema (R2)", () => {
    const idea = buildIdea({ notes: "Première ligne\nsuite" });
    expect(() => updateItem(idea, { title: "Un autre titre" })).not.toThrow();
  });
});

describe("resurfacedOn and snoozedUntil (FR-054)", () => {
  it("are accepted on ideas as calendar dates", () => {
    const idea = updateItem(buildIdea(), { resurfacedOn: TODAY, snoozedUntil: "2027-01-09" });
    expect(idea.resurfacedOn).toBe(TODAY);
    expect(idea.snoozedUntil).toBe("2027-01-09");
  });

  it.each(["2026-13-01", "10/12/2026", "2026-12-10T00:00:00Z", ""])(
    "refuses the date %j",
    (date) => {
      expect(() => updateItem(buildIdea(), { resurfacedOn: date })).toThrow();
      expect(itemWireSchema.safeParse(ideaWire({ snoozed_until: date })).success).toBe(false);
    },
  );

  it.each(ITEM_TYPES.filter((type) => type !== "idea"))("are refused on %s", (type) => {
    const item = itemOf(type);
    expect(() => updateItem(item, { resurfacedOn: TODAY })).toThrow(
      `resurfacedOn must be null for type ${type}`,
    );
    expect(() => updateItem(item, { snoozedUntil: TODAY })).toThrow(
      `snoozedUntil must be null for type ${type}`,
    );
    expect(messagesOf({ ...itemToWire(item), resurfaced_on: TODAY })).toContain(
      `resurfacedOn must be null for type ${type}`,
    );
  });

  it("round-trip through the wire", () => {
    const idea = updateItem(buildIdea(), {
      resurfacedOn: TODAY,
      snoozedUntil: "2027-01-09",
      fieldsUpdatedAt: { resurfacedOn: "1765357200000-0-dev1" },
    });
    const wire = itemToWire(idea);
    expect(wire.resurfaced_on).toBe(TODAY);
    expect(wire.snoozed_until).toBe("2027-01-09");
    expect(wire.fields_updated_at.resurfaced_on).toBe("1765357200000-0-dev1");
    const back = wireToItem(itemWireSchema.parse(wire));
    expect(back).toEqual(idea);
  });

  it("read absent wire keys as null", () => {
    const wire = ideaWire() as Record<string, unknown>;
    delete wire.resurfaced_on;
    delete wire.snoozed_until;
    const item = wireToItem(itemWireSchema.parse(wire));
    expect(item.resurfacedOn).toBeNull();
    expect(item.snoozedUntil).toBeNull();
  });

  it("parse stored rows of other types without the keys", () => {
    const stored = itemToWire(itemOf("book")) as Record<string, unknown>;
    delete stored.resurfaced_on;
    delete stored.snoozed_until;
    const item = wireToItem(itemWireSchema.parse(stored));
    expect(item.resurfacedOn).toBeNull();
    expect(item.snoozedUntil).toBeNull();
  });

  it("parse a domain item stored before the fields existed", () => {
    const stored = { ...itemOf("book") } as Record<string, unknown>;
    delete stored.resurfacedOn;
    delete stored.snoozedUntil;
    expect(updateItem(stored as Item, {}).resurfacedOn).toBeNull();
  });
});
