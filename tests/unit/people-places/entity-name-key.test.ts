import { describe, expect, it } from "vitest";

import { PEOPLE_PLACES_NAMESPACE, deterministicUuid } from "@/domain/deterministic-uuid";
import { displaySpelling, entityNameKey } from "@/domain/entity-name-key";
import { personIdForName, placeIdForName } from "@/domain/named-entity";

describe("entityNameKey (FR-019)", () => {
  it("ignores case, accents, edge and repeated spaces", () => {
    const key = entityNameKey("Camille");
    for (const variant of ["camille", "CAMILLE", "  Camille  ", "Camîlle", "camille "]) {
      expect(entityNameKey(variant)).toBe(key);
    }
    expect(entityNameKey("Élodie")).toBe("elodie");
    expect(entityNameKey("Jean   Dupont")).toBe("jean dupont");
    expect(entityNameKey("Jean\t\nDupont")).toBe("jean dupont");
  });

  it("keeps different names apart", () => {
    expect(entityNameKey("Léa")).not.toBe(entityNameKey("Léo"));
    expect(entityNameKey("Chez mamie")).not.toBe(entityNameKey("Chez mamy"));
  });

  it("is empty for blank text", () => {
    expect(entityNameKey("   ")).toBe("");
    expect(entityNameKey("")).toBe("");
  });

  it("displays a spelling trimmed, with single spaces", () => {
    expect(displaySpelling("  Camille   Dupont ")).toBe("Camille Dupont");
  });
});

describe("deterministic ids for the reconcile (FR-018)", () => {
  it("uses a fixed namespace that never changes", () => {
    expect(PEOPLE_PLACES_NAMESPACE).toBe("0e17a1e5-7e0b-4c1a-9e17-017017017017");
  });

  it("derives the same id from every spelling of a name, on every device", async () => {
    const id = await personIdForName("Camille");
    expect(await personIdForName("  camille ")).toBe(id);
    expect(id).toBe(await deterministicUuid(PEOPLE_PLACES_NAMESPACE, "person:camille"));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("keeps people and places with the same name apart", async () => {
    expect(await personIdForName("Paris")).not.toBe(await placeIdForName("Paris"));
    expect(await placeIdForName("Strasbourg")).toBe(
      await deterministicUuid(PEOPLE_PLACES_NAMESPACE, "place:strasbourg"),
    );
  });

  it("matches fixed vectors", async () => {
    expect(await personIdForName("Camille")).toBe(
      await deterministicUuid("0e17a1e5-7e0b-4c1a-9e17-017017017017", "person:camille"),
    );
  });
});
