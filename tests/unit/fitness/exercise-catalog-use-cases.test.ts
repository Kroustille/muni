import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { createExerciseCatalogUseCases } from "@/application/fitness/exercise-catalog";
import type { FitnessExerciseCatalogStore } from "@/application/ports/fitness-settings-repository";
import {
  BUNDLED_EXERCISE_CATALOG_VERSION,
  exerciseCatalogDocumentSchema,
  sortCatalogForPicker,
  type ExerciseCatalogDocument,
  type StoredCatalogExercise,
} from "@/domain/fitness/catalog";
import { MUSCLE_GROUPS } from "@/domain/fitness/muscles";
import { catalogEntries } from "./fixtures";

/** T1918 (A15): the picker and the workout read the catalog from IndexedDB, not the network. */

function memoryStore(version?: number, entries: StoredCatalogExercise[] = []) {
  let stored = version;
  const rows = new Map(entries.map((entry) => [entry.id, entry]));
  const store: FitnessExerciseCatalogStore = {
    getVersion: async () => stored,
    setVersion: async (next) => {
      stored = next;
    },
    list: async () => [...rows.values()],
    upsertMany: async (list) => {
      for (const entry of list) rows.set(entry.id, entry);
    },
    getById: async (id) => rows.get(id),
  };
  return store;
}

const bundled: ExerciseCatalogDocument = {
  version: BUNDLED_EXERCISE_CATALOG_VERSION,
  locale: "fr",
  exercises: [catalogEntries.external, catalogEntries.pushUps, catalogEntries.timed],
};

describe("exercise catalog use cases", () => {
  it("ships the muscle groups of the bundled muscles catalog", () => {
    const doc = JSON.parse(readFileSync("public/fitness/muscles.catalog.json", "utf8")) as {
      muscles: unknown[];
    };
    expect(MUSCLE_GROUPS).toEqual(doc.muscles);
  });

  it("knows the version of the catalog it ships", () => {
    const doc = exerciseCatalogDocumentSchema.parse(
      JSON.parse(readFileSync("public/fitness/exercises.catalog.json", "utf8")),
    );
    expect(BUNDLED_EXERCISE_CATALOG_VERSION).toBe(doc.version);
  });

  it("seeds an empty store once, then lists from it without loading the document again", async () => {
    const store = memoryStore();
    let loads = 0;
    const uc = createExerciseCatalogUseCases({
      catalog: store,
      loadExercises: async () => {
        loads += 1;
        return bundled;
      },
    });

    const first = await uc.listExercises();
    const second = await uc.listExercises();

    expect(loads).toBe(1);
    expect(first.map((entry) => entry.id).sort()).toEqual(
      bundled.exercises.map((entry) => entry.id).sort(),
    );
    expect(first[0]).not.toHaveProperty("catalogVersion");
    expect(second).toEqual(first);
  });

  it("never loads the document when the store already holds this version", async () => {
    const store = memoryStore(BUNDLED_EXERCISE_CATALOG_VERSION, [
      { ...catalogEntries.external, catalogVersion: BUNDLED_EXERCISE_CATALOG_VERSION },
    ]);
    const uc = createExerciseCatalogUseCases({
      catalog: store,
      loadExercises: async () => {
        throw new Error("no network");
      },
    });

    expect((await uc.listExercises()).map((entry) => entry.id)).toEqual([
      catalogEntries.external.id,
    ]);
    expect(await uc.getExercise(catalogEntries.external.id)).toEqual(catalogEntries.external);
    expect(await uc.getExercise("inconnu")).toBeUndefined();
  });

  it("lists what is stored when the document cannot load (offline before the first seed)", async () => {
    const old = { ...catalogEntries.pushUps, catalogVersion: 1 };
    const uc = createExerciseCatalogUseCases({
      catalog: memoryStore(1, [old]),
      loadExercises: async () => {
        throw new Error("offline");
      },
    });

    expect((await uc.listExercises()).map((entry) => entry.id)).toEqual([
      catalogEntries.pushUps.id,
    ]);
  });
});

describe("sortCatalogForPicker", () => {
  it("orders by muscle group, then by name in French order", () => {
    const muscles = [
      { id: "dos", nameFr: "Dos", sortOrder: 2 },
      { id: "pectoraux", nameFr: "Pectoraux", sortOrder: 1 },
    ];
    const entry = (id: string, nameFr: string, category: string) => ({
      ...catalogEntries.external,
      id,
      nameFr,
      category,
    });
    const sorted = sortCatalogForPicker(
      [
        entry("rowing", "Rowing", "dos"),
        entry("ecarte", "Écarté", "pectoraux"),
        entry("autre", "Autre", "inconnu"),
        entry("dc", "Développé couché", "pectoraux"),
      ],
      muscles,
    );
    expect(sorted.map((e) => e.id)).toEqual(["dc", "ecarte", "rowing", "autre"]);
  });
});
