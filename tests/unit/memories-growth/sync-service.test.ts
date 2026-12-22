import { describe, expect, it } from "vitest";

import { validatePushMemoriesGrowth } from "@/application/server/memories-growth-sync-service";
import { SyncValidationError } from "@/application/server/sync-service";
import { goalToWire } from "@/domain/goal";
import { souvenirToWire } from "@/domain/souvenir";
import { buildGoal, buildSouvenir } from "./fixtures";

describe("validatePushMemoriesGrowth", () => {
  it("accepts valid rows and treats missing keys as empty", () => {
    const souvenir = souvenirToWire(buildSouvenir());
    expect(validatePushMemoriesGrowth({ souvenirs: [souvenir] })).toEqual({
      souvenirs: [souvenir],
      goals: [],
      goalCheckins: [],
      achievements: [],
    });
  });

  it("reports row errors with index and id", () => {
    const blank = souvenirToWire(buildSouvenir({ title: "  " }));
    try {
      validatePushMemoriesGrowth({ souvenirs: [souvenirToWire(buildSouvenir()), blank] });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(SyncValidationError);
      expect((error as SyncValidationError).rowErrors[0]).toMatchObject({ index: 1, id: blank.id });
    }
  });

  it("applies cross-field goal rules", () => {
    expect(() =>
      validatePushMemoriesGrowth({
        goals: [goalToWire(buildGoal({ targetKind: "done", metric: "books" }))],
      }),
    ).toThrow(SyncValidationError);
  });
});
