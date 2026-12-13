import { describe, expect, it } from "vitest";

import { GENESIS_STAMP, NAMED_ENTITY_NOTE_MAX, PeoplePlacesError } from "@/domain/named-entity";
import {
  PERSON_NAME_MAX,
  cleanPersonName,
  mergePerson,
  personToWire,
  personWireSchema,
  validatePerson,
  wireToPerson,
} from "@/domain/person";
import {
  PLACE_NAME_MAX,
  cleanPlaceName,
  mergePlace,
  placeToWire,
  placeWireSchema,
  wireToPlace,
} from "@/domain/place";
import { cleanEntityNote } from "@/domain/named-entity";
import { buildPerson, buildPlace, stamp, DEVICE_B } from "./fixtures";

describe("person and place names (FR-001)", () => {
  it("trims names and bounds them at 100 (person) and 120 (place)", () => {
    expect(cleanPersonName("  Camille ")).toBe("Camille");
    expect(cleanPersonName("x".repeat(PERSON_NAME_MAX))).toHaveLength(100);
    expect(() => cleanPersonName("x".repeat(101))).toThrow(PeoplePlacesError);
    expect(cleanPlaceName("x".repeat(PLACE_NAME_MAX))).toHaveLength(120);
    expect(() => cleanPlaceName("x".repeat(121))).toThrow(PeoplePlacesError);
  });

  it("refuses a name made only of spaces", () => {
    expect(() => cleanPersonName("   ")).toThrow(
      expect.objectContaining({ code: "name_required" }),
    );
    expect(() => cleanPlaceName("")).toThrow(expect.objectContaining({ code: "name_required" }));
  });

  it("keeps a note of at most 2 000 characters; a blank note is null", () => {
    expect(cleanEntityNote("  Ma sœur  ")).toBe("Ma sœur");
    expect(cleanEntityNote("   ")).toBeNull();
    expect(cleanEntityNote(null)).toBeNull();
    expect(cleanEntityNote("x".repeat(NAMED_ENTITY_NOTE_MAX))).toHaveLength(2000);
    expect(() => cleanEntityNote("x".repeat(2001))).toThrow(
      expect.objectContaining({ code: "note_too_long" }),
    );
  });

  it("refuses a merge into itself", () => {
    const person = buildPerson();
    expect(validatePerson({ ...person, mergedIntoId: person.id })).toBe("merge_self");
    expect(validatePerson(person)).toBeNull();
  });
});

describe("wire codec", () => {
  it("round-trips a person through the snake_case wire", () => {
    const person = buildPerson({
      note: "Ma sœur",
      fieldsUpdatedAt: { name: stamp(1), mergedIntoId: stamp(2), deletedAt: stamp(3) },
    });
    const wire = personToWire(person, "2026-12-09T18:30:00.000Z");
    expect(wire).toMatchObject({ name: "Camille", note: "Ma sœur", merged_into_id: null });
    expect(wire.fields_updated_at).toEqual({
      name: stamp(1),
      merged_into_id: stamp(2),
      deleted_at: stamp(3),
    });
    expect(personWireSchema.safeParse(wire).success).toBe(true);
    expect(wireToPerson(wire)).toEqual(person);
  });

  it("round-trips a place", () => {
    const place = buildPlace({ note: "Le bistrot du coin" });
    expect(wireToPlace(placeToWire(place))).toEqual(place);
    expect(placeWireSchema.safeParse(placeToWire(place)).success).toBe(true);
  });

  it("refuses on the wire: blank names, long names and notes, a self merge, a user_id", () => {
    const wire = personToWire(buildPerson());
    expect(personWireSchema.safeParse({ ...wire, name: "  " }).success).toBe(false);
    expect(personWireSchema.safeParse({ ...wire, name: "x".repeat(101) }).success).toBe(false);
    expect(placeWireSchema.safeParse({ ...wire, name: "x".repeat(120) }).success).toBe(true);
    expect(personWireSchema.safeParse({ ...wire, note: "x".repeat(2001) }).success).toBe(false);
    expect(personWireSchema.safeParse({ ...wire, merged_into_id: wire.id }).success).toBe(false);
    expect(personWireSchema.safeParse({ ...wire, user_id: wire.id }).success).toBe(false);
  });

  it("reads a row from a later server without its unknown fields or their stamps", () => {
    const wire = {
      ...personToWire(buildPerson({ fieldsUpdatedAt: { name: stamp(1) } })),
      birthday: "2000-01-01",
      fields_updated_at: { name: stamp(1), birthday: stamp(2) },
    };
    const person = wireToPerson(wire as never);
    expect(person).not.toHaveProperty("birthday");
    expect(person.fieldsUpdatedAt).toEqual({ name: stamp(1) });
  });
});

describe("merge (per-field LWW)", () => {
  it("keeps the later write of each field, whichever side it is on", () => {
    const base = buildPerson();
    const renamed = personToWire({
      ...base,
      name: "Camille D.",
      fieldsUpdatedAt: { name: stamp(2000) },
    });
    const noted = personToWire({
      ...base,
      note: "Ma sœur",
      fieldsUpdatedAt: { name: stamp(1000), note: stamp(3000, DEVICE_B) },
    });
    for (const merged of [mergePerson(renamed, noted), mergePerson(noted, renamed)]) {
      expect(merged.name).toBe("Camille D.");
      expect(merged.note).toBe("Ma sœur");
    }
  });

  it("a row created by the reconcile (genesis stamp) loses to any real rename", () => {
    const genesis = buildPerson({
      name: "camille",
      fieldsUpdatedAt: { name: GENESIS_STAMP, note: GENESIS_STAMP },
    });
    const renamed = { ...genesis, name: "Camille", fieldsUpdatedAt: { name: stamp(5) } };
    for (const merged of [
      mergePerson(personToWire(genesis), personToWire(renamed)),
      mergePerson(personToWire(renamed), personToWire(genesis)),
    ]) {
      expect(merged.name).toBe("Camille");
    }
  });

  it("two devices creating the same genesis row with different spellings converge", () => {
    const id = buildPlace().id;
    const a = placeToWire(
      buildPlace({ id, name: "Strasbourg", fieldsUpdatedAt: { name: GENESIS_STAMP } }),
    );
    const b = placeToWire(
      buildPlace({ id, name: "strasbourg", fieldsUpdatedAt: { name: GENESIS_STAMP } }),
    );
    expect(mergePlace(a, b).name).toBe(mergePlace(b, a).name);
  });

  it("a tombstone with a merge pointer wins over an older rename", () => {
    const base = buildPerson();
    const merged = personToWire({
      ...base,
      mergedIntoId: buildPerson().id,
      deletedAt: "2026-12-10T10:00:00.000Z",
      fieldsUpdatedAt: { mergedIntoId: stamp(20), deletedAt: stamp(20) },
    });
    const renamed = personToWire({ ...base, name: "Cam", fieldsUpdatedAt: { name: stamp(10) } });
    const result = mergePerson(renamed, merged);
    expect(result.deleted_at).not.toBeNull();
    expect(result.merged_into_id).toBe(merged.merged_into_id);
    expect(result.name).toBe("Cam");
  });
});
