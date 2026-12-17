import { describe, expect, it } from "vitest";

import {
  ITEM_TYPES,
  TYPE_SPECIFIC_FIELDS,
  effectiveRealizedOn,
  itemToWire,
  itemWireSchema,
  newItem,
  updateItem,
  wireToItem,
  withProjectIdeaDefaults,
  type Item,
  type ItemType,
} from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";

import {
  buildProjectIdea,
  DEVICE_ONE,
  DEVICE_TWO,
  LIVE_PROJECT_ID,
  noonOf,
  stampOn,
  TODAY,
  YESTERDAY,
} from "./fixtures";

/**
 * 024 T2408 (plan § Item fields): `projectId`, `projectRank` and `realizedOn` on ideas only,
 * omitted from the wire while null, read as null on rows stored before 024, and the effective
 * realization day.
 */

const PROJECT_FIELDS = ["projectId", "projectRank", "realizedOn"] as const;
const VALUES = { projectId: LIVE_PROJECT_ID, projectRank: "a0", realizedOn: TODAY } as const;
const WIRE_KEYS = ["project_id", "project_rank", "realized_on"] as const;
const ID = "0f9d2c4e-5a1b-4c3d-9e8f-7a6b5c4d3e24";

function itemOf(type: ItemType): Item {
  return newItem({
    id: ID,
    type,
    title: "Titre",
    createdAt: "2026-12-01T12:00:00.000Z",
    ...(type === "music_track" ? { artist: "Un groupe" } : {}),
    ...(type === "idea" ? { notes: "Titre" } : {}),
  });
}

describe("project idea fields (T2408)", () => {
  it("are type-specific fields", () => {
    for (const field of PROJECT_FIELDS) expect(TYPE_SPECIFIC_FIELDS).toContain(field);
  });

  it("are accepted on ideas, through newItem and updateItem", () => {
    const created = newItem({
      id: ID,
      type: "idea",
      title: "Export CSV",
      createdAt: "2026-12-01T12:00:00.000Z",
      notes: "Export CSV",
      ...VALUES,
    });
    expect(created).toMatchObject(VALUES);
    const idea = updateItem(buildProjectIdea(), VALUES);
    expect(idea).toMatchObject(VALUES);
  });

  it("are null on a new idea", () => {
    const idea = itemOf("idea");
    expect(idea.projectId).toBeNull();
    expect(idea.projectRank).toBeNull();
    expect(idea.realizedOn).toBeNull();
  });

  it.each(ITEM_TYPES.filter((type) => type !== "idea"))("are refused on %s", (type) => {
    const item = itemOf(type);
    for (const field of PROJECT_FIELDS) {
      expect(() => updateItem(item, { [field]: VALUES[field] })).toThrow(
        `${field} must be null for type ${type}`,
      );
    }
    const wire = { ...itemToWire(item), project_id: LIVE_PROJECT_ID };
    expect(itemWireSchema.safeParse(wire).success).toBe(false);
  });

  it.each(["", "a-b", "é", "a b", "x".repeat(65)])("refuses the rank %j", (projectRank) => {
    expect(() => updateItem(buildProjectIdea(), { projectRank })).toThrow();
    const wire = { ...itemToWire(buildProjectIdea()), project_rank: projectRank };
    expect(itemWireSchema.safeParse(wire).success).toBe(false);
  });

  it.each(["0", "Zz", "x".repeat(64)])("accepts the rank %j", (projectRank) => {
    expect(updateItem(buildProjectIdea(), { projectRank }).projectRank).toBe(projectRank);
  });

  it.each(["2026-13-01", "17/12/2026", "2026-12-17T00:00:00Z", ""])(
    "refuses the day %j",
    (realizedOn) => {
      expect(() => updateItem(buildProjectIdea(), { realizedOn })).toThrow();
      const wire = { ...itemToWire(buildProjectIdea()), realized_on: realizedOn };
      expect(itemWireSchema.safeParse(wire).success).toBe(false);
    },
  );

  it("refuses a project id that is not a uuid", () => {
    expect(() => updateItem(buildProjectIdea(), { projectId: "muni" })).toThrow();
  });
});

describe("project idea fields on the wire", () => {
  it("are omitted while null", () => {
    const wire = itemToWire(buildProjectIdea());
    for (const key of WIRE_KEYS) expect(wire).not.toHaveProperty(key);
  });

  it("round trip with their stamps", () => {
    const idea = buildProjectIdea({
      projectId: LIVE_PROJECT_ID,
      projectRank: "b",
      status: "realized",
      realizedOn: YESTERDAY,
    });
    const wire = itemToWire(idea);
    expect(wire).toMatchObject({
      project_id: LIVE_PROJECT_ID,
      project_rank: "b",
      realized_on: YESTERDAY,
    });
    expect(Object.keys(wire.fields_updated_at)).toEqual(
      expect.arrayContaining(["project_id", "project_rank", "realized_on"]),
    );
    expect(itemWireSchema.parse(wire)).toEqual(wire);
    expect(wireToItem(wire)).toEqual(idea);
  });

  it("read as null from a row without the keys (a server before 024)", () => {
    const wire = itemToWire(buildProjectIdea());
    const item = wireToItem(wire);
    expect(item.projectId).toBeNull();
    expect(item.projectRank).toBeNull();
    expect(item.realizedOn).toBeNull();
  });
});

describe("withProjectIdeaDefaults (rows stored before 024)", () => {
  it("reads the missing fields as null and leaves complete rows as they are", () => {
    const idea = buildProjectIdea();
    const old: Record<string, unknown> = { ...idea };
    for (const key of PROJECT_FIELDS) delete old[key];
    expect(withProjectIdeaDefaults(old as Item)).toMatchObject({
      projectId: null,
      projectRank: null,
      realizedOn: null,
    });
    expect(withProjectIdeaDefaults(idea)).toBe(idea);
  });
});

describe("effectiveRealizedOn", () => {
  it("is the stored day of a realized idea", () => {
    const idea = buildProjectIdea({ status: "realized", realizedOn: YESTERDAY });
    expect(effectiveRealizedOn(idea)).toBe(YESTERDAY);
  });

  it("is null for an idea that is not realized, whatever day it holds", () => {
    expect(effectiveRealizedOn(buildProjectIdea())).toBeNull();
    expect(effectiveRealizedOn(buildProjectIdea({ status: null }))).toBeNull();
    expect(effectiveRealizedOn(buildProjectIdea({ status: "archived" }))).toBeNull();
    const reopenedByOlderTab = buildProjectIdea({ status: "open", realizedOn: YESTERDAY });
    expect(effectiveRealizedOn(reopenedByOlderTab)).toBeNull();
  });

  it("falls back to the local day of the status stamp (an older tab realized it)", () => {
    const wall = noonOf("2026-12-12");
    const idea = buildProjectIdea({
      status: "realized",
      statusStamp: stampOn(DEVICE_TWO, wall),
    });
    expect(effectiveRealizedOn(idea)).toBe(localCalendarDate(wall));
  });

  it("prefers the status stamp's day when an older tab realized it again after the day was set", () => {
    const idea = buildProjectIdea({ status: "realized", realizedOn: "2026-12-05" });
    const later = stampOn(DEVICE_TWO, noonOf("2026-12-14"));
    const rerealized: Item = {
      ...idea,
      fieldsUpdatedAt: {
        ...idea.fieldsUpdatedAt,
        realizedOn: stampOn(DEVICE_ONE, noonOf("2026-12-05")),
        status: later,
      },
    };
    expect(effectiveRealizedOn(rerealized)).toBe(localCalendarDate(noonOf("2026-12-14")));
  });

  it("falls back to the creation day when the status was never stamped", () => {
    const idea = { ...buildProjectIdea({ status: "realized" }), fieldsUpdatedAt: {} };
    expect(effectiveRealizedOn(idea)).toBe(localCalendarDate(Date.parse(idea.createdAt)));
  });
});
