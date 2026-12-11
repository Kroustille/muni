import { describe, expect, it } from "vitest";

import { holdsUnsyncedChanges, merge } from "@/domain/merge";
import { itemToWire, itemWireSchema, newItem, type ItemWire } from "@/domain/item";

/**
 * The item merge resolves every synced field by its own stamp, so a field changed on one device
 * reaches the others whatever else changed meanwhile. The field list is read from the wire schema:
 * a field added to `item.ts` is checked here without editing this file.
 */

/** Wire keys that identify the row or carry sync metadata: they are not edited, so not merged. */
const NOT_SYNCED_FIELDS = ["id", "type", "created_at", "fields_updated_at", "server_updated_at"];
/** Fields that only ever grow: both devices' entries are kept. */
const GROW_ONLY_FIELDS = ["cooked_dates"];
const SYNCED_FIELDS = Object.keys(itemWireSchema.shape).filter(
  (key) => !NOT_SYNCED_FIELDS.includes(key),
);

const BASE = "1767261600000-0-device-a";
const OLDER = "1767261630000-0-device-a";
const NEWER = "1767261660000-0-device-b";

function wire(type: ItemWire["type"], overrides: Partial<ItemWire> = {}): ItemWire {
  const base = itemToWire(
    newItem({
      id: "11111111-1111-4111-8111-111111111111",
      type,
      title: "Ratatouille",
      createdAt: "2026-01-01T10:00:00.000Z",
    }),
  );
  return { ...base, fields_updated_at: { title: BASE }, ...overrides };
}

/** `field` holding `value`, stamped `stamp`, on an otherwise blank row. */
function withField(field: string, value: unknown, stamp: string): ItemWire {
  const row = wire("book") as Record<string, unknown>;
  row[field] = value;
  row.fields_updated_at = { title: BASE, [field]: stamp };
  return row as ItemWire;
}

describe("merge: every synced item field", () => {
  it("reads the synced fields from the wire schema", () => {
    expect(SYNCED_FIELDS).toEqual(
      expect.arrayContaining(["title", "tags", "pages_read", "cooked_dates", "episode_progress"]),
    );
    expect(SYNCED_FIELDS).not.toContain("fields_updated_at");
  });

  it.each(SYNCED_FIELDS.filter((field) => !GROW_ONLY_FIELDS.includes(field)))(
    "%s: the device that changed it last wins, whichever side it is",
    (field) => {
      const older = withField(field, [`older ${field}`], OLDER);
      const newer = withField(field, [`newer ${field}`], NEWER);

      for (const merged of [merge(older, newer), merge(newer, older)]) {
        expect((merged as Record<string, unknown>)[field]).toEqual([`newer ${field}`]);
        expect(merged.fields_updated_at[field]).toBe(NEWER);
      }
    },
  );

  it.each(GROW_ONLY_FIELDS)("%s: entries added on either device are all kept", (field) => {
    const a = withField(field, ["2026-01-03", "2026-01-01"], OLDER);
    const b = withField(field, ["2026-01-02", "2026-01-01"], NEWER);

    for (const merged of [merge(a, b), merge(b, a)]) {
      expect((merged as Record<string, unknown>)[field]).toEqual([
        "2026-01-01",
        "2026-01-02",
        "2026-01-03",
      ]);
      expect(merged.fields_updated_at[field]).toBe(NEWER);
    }
  });
});

describe("merge: changes made on device B reach device A", () => {
  // Device A holds a notes edit not pushed yet; device B changed another field meanwhile.
  const onA = (overrides: Partial<ItemWire>) =>
    wire("book", {
      notes: "relu cet été",
      fields_updated_at: { title: BASE, notes: NEWER },
      ...overrides,
    });

  it("brings the tags changed on device B to device A", () => {
    const a = onA({ tags: ["poche"] });
    const b = wire("book", {
      tags: ["poche", "à offrir"],
      fields_updated_at: { title: BASE, tags: OLDER },
    });

    const merged = merge(a, b);

    expect(merged.tags).toEqual(["poche", "à offrir"]);
    expect(merged.notes).toBe("relu cet été");
    expect(merge(b, a)).toEqual(merged);
  });

  it("brings the pages read on device B to device A", () => {
    const a = onA({ pages_read: 40 });
    const b = wire("book", {
      pages_read: 120,
      fields_updated_at: { title: BASE, pages_read: OLDER },
    });

    const merged = merge(a, b);

    expect(merged.pages_read).toBe(120);
    expect(merged.notes).toBe("relu cet été");
    expect(merge(b, a)).toEqual(merged);
  });

  it("keeps the dates a recipe was cooked on both devices", () => {
    const a = wire("recipe", {
      cooked_dates: ["2026-01-01", "2026-01-05"],
      fields_updated_at: { title: BASE, cooked_dates: NEWER },
    });
    const b = wire("recipe", {
      cooked_dates: ["2026-01-01", "2026-01-04"],
      fields_updated_at: { title: BASE, cooked_dates: OLDER },
    });

    const merged = merge(a, b);

    expect(merged.cooked_dates).toEqual(["2026-01-01", "2026-01-04", "2026-01-05"]);
    expect(merged.fields_updated_at.cooked_dates).toBe(NEWER);
    expect(merge(b, a)).toEqual(merged);
    expect(itemWireSchema.safeParse(merged).success).toBe(true);
  });

  it("resolves each field on its own: the latest tags and the latest pages read can come from different devices", () => {
    const a = wire("book", {
      tags: ["polar"],
      pages_read: 40,
      fields_updated_at: { title: BASE, tags: NEWER, pages_read: OLDER },
    });
    const b = wire("book", {
      tags: ["roman"],
      pages_read: 120,
      fields_updated_at: { title: BASE, tags: OLDER, pages_read: NEWER },
    });

    const merged = merge(a, b);

    expect(merged.tags).toEqual(["polar"]);
    expect(merged.pages_read).toBe(120);
    expect(merged.fields_updated_at).toEqual({ title: BASE, tags: NEWER, pages_read: NEWER });
    expect(merge(b, a)).toEqual(merged);
  });

  it("keeps a removed tag removed: tags are a whole value, not a union", () => {
    const a = wire("book", { tags: ["poche"], fields_updated_at: { title: BASE, tags: NEWER } });
    const b = wire("book", {
      tags: ["poche", "à offrir"],
      fields_updated_at: { title: BASE, tags: OLDER },
    });

    expect(merge(a, b).tags).toEqual(["poche"]);
    expect(merge(b, a).tags).toEqual(["poche"]);
  });

  it("merges an idea's resurfacing days and its text each on their own stamp (021)", () => {
    const idea = (overrides: Partial<ItemWire>): ItemWire => ({
      ...itemToWire(
        newItem({
          id: "11111111-1111-4111-8111-111111111121",
          type: "idea",
          title: "Une idée",
          createdAt: "2026-01-01T10:00:00.000Z",
          notes: "Une idée",
        }),
      ),
      fields_updated_at: { title: BASE, notes: BASE },
      ...overrides,
    });
    // A edited the text; B claimed the idea on Aujourd'hui, then snoozed it.
    const a = idea({
      title: "Nouvelle idée",
      notes: "Nouvelle idée\nsuite",
      fields_updated_at: { title: NEWER, notes: NEWER },
    });
    const b = idea({
      resurfaced_on: "2026-01-02",
      snoozed_until: "2026-02-01",
      fields_updated_at: { title: BASE, notes: BASE, resurfaced_on: OLDER, snoozed_until: OLDER },
    });

    const merged = merge(a, b);

    expect(merged).toMatchObject({
      title: "Nouvelle idée",
      notes: "Nouvelle idée\nsuite",
      resurfaced_on: "2026-01-02",
      snoozed_until: "2026-02-01",
    });
    expect(merge(b, a)).toEqual(merged);
    expect(itemWireSchema.safeParse(merged).success).toBe(true);
  });

  it("is idempotent and leaves a field neither side changed as it was", () => {
    const a = wire("recipe", {
      cooked_dates: ["2026-01-05", "2026-01-01"],
      fields_updated_at: { title: BASE, cooked_dates: OLDER },
    });

    expect(merge(a, a)).toEqual(a);
    const merged = merge(a, wire("recipe"));
    expect(merge(merged, a)).toEqual(merged);
    expect(merge(merged, merged)).toEqual(merged);
  });
});

describe("holdsUnsyncedChanges: what the server copy still lacks", () => {
  const recipe = (dates: string[], stamp: string, extra: Record<string, string> = {}) =>
    wire("recipe", {
      cooked_dates: dates,
      fields_updated_at: { title: BASE, cooked_dates: stamp, ...extra },
    });

  it("is true for a field stamped later here", () => {
    expect(holdsUnsyncedChanges(recipe(["2026-01-01"], NEWER), recipe(["2026-01-01"], OLDER))).toBe(
      true,
    );
  });

  it("is true for a cook the server lacks, even stamped before the server's", () => {
    expect(holdsUnsyncedChanges(recipe(["2026-01-02"], OLDER), recipe(["2026-01-03"], NEWER))).toBe(
      true,
    );
  });

  it("is false once the server holds every cook and every field", () => {
    const local = recipe(["2026-01-02"], OLDER);
    const server = recipe(["2026-01-02", "2026-01-03"], NEWER);

    expect(holdsUnsyncedChanges(local, server)).toBe(false);
    expect(holdsUnsyncedChanges(wire("recipe"), wire("recipe"))).toBe(false);
  });
});
