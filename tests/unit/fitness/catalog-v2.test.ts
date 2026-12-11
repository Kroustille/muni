import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  defaultStepKg,
  exerciseCatalogDocumentSchema,
  harderVariantOf,
  loadTypeOf,
  measureOf,
  type ExerciseCatalogEntry,
} from "@/domain/fitness/catalog";
import { seedExerciseCatalogIfNeeded } from "@/application/fitness/seed-exercise-catalog";
import type { FitnessExerciseCatalogStore } from "@/application/ports/fitness-settings-repository";
import type { StoredCatalogExercise } from "@/domain/fitness/catalog";
import { catalogEntries } from "./fixtures";

/** T1916: catalog v2 (data-model § Catalog v2, research R5 and R6). */

const SPEC_CATALOG = "specs/008-fitness-training/exercises.catalog.json";
const SPEC_MUSCLES = "specs/008-fitness-training/muscles.catalog.json";
const VALIDATOR = "specs/008-fitness-training/validate-catalog.mjs";

const entry = (overrides: Partial<ExerciseCatalogEntry>): ExerciseCatalogEntry => ({
  ...catalogEntries.external,
  ...overrides,
});

describe("load type, measure, default step, harder variant", () => {
  it.each([
    ["a barbell lift", catalogEntries.external, "external", "reps", 2.5],
    ["dumbbells", catalogEntries.dumbbells, "external", "reps", 2],
    ["a kettlebell", catalogEntries.kettlebell, "external", "reps", 4],
    ["a machine", catalogEntries.machine, "external", "reps", 5],
    ["a cable", entry({ equipment: ["câble"] }), "external", "reps", 5],
    ["an accessory", entry({ equipment: ["accessoire"] }), "external", "reps", 2.5],
    ["push-ups", catalogEntries.pushUps, "bodyweight", "reps", 2.5],
    ["an assisted machine (explicit)", catalogEntries.assisted, "assisted", "reps", 5],
    ["the plank (explicit time)", catalogEntries.timed, "bodyweight", "time", 2.5],
    ["a run", catalogEntries.cardio, "none", "time", 2.5],
    ["a stretch", catalogEntries.mobility, "none", "time", 2.5],
  ] as const)("%s", (_label, catalogEntry, load, measure, step) => {
    expect(loadTypeOf(catalogEntry)).toBe(load);
    expect(measureOf(catalogEntry)).toBe(measure);
    expect(defaultStepKg(catalogEntry)).toBe(step);
  });

  it("falls back to a loaded exercise measured in reps when the entry is unknown", () => {
    expect(loadTypeOf(undefined)).toBe("external");
    expect(measureOf(undefined)).toBe("reps");
    expect(defaultStepKg(undefined)).toBe(2.5);
  });

  it("reads the harder variant", () => {
    expect(harderVariantOf(catalogEntries.bodyweight)).toBe("pompes");
    expect(harderVariantOf(catalogEntries.external)).toBeNull();
    expect(harderVariantOf(undefined)).toBeNull();
  });
});

describe("the bundled catalog v2", () => {
  const doc = exerciseCatalogDocumentSchema.parse(JSON.parse(readFileSync(SPEC_CATALOG, "utf8")));
  const byId = new Map(doc.exercises.map((e) => [e.id, e]));

  it("is version 2 and the copy served to the app is the same file", () => {
    expect(doc.version).toBe(2);
    expect(readFileSync("public/fitness/exercises.catalog.json", "utf8")).toBe(
      readFileSync(SPEC_CATALOG, "utf8"),
    );
  });

  it("carries the explicit overrides and the variant chains", () => {
    expect(loadTypeOf(byId.get("tractions-assistees"))).toBe("assisted");
    expect(measureOf(byId.get("planche"))).toBe("time");
    expect(measureOf(byId.get("planche-laterale"))).toBe("time");
    expect(harderVariantOf(byId.get("pompes-inclinees"))).toBe("pompes");
    expect(harderVariantOf(byId.get("pompes"))).toBe("pompes-declivees");
    expect(harderVariantOf(byId.get("tractions-assistees"))).toBe("traction-supination");
    expect(harderVariantOf(byId.get("traction-supination"))).toBe("traction-pronation");
  });

  it("keeps the 008 ids", () => {
    expect(doc.exercises).toHaveLength(121);
  });
});

describe("validate-catalog.mjs", () => {
  const run = (exercises: unknown): { ok: boolean; output: string } => {
    const dir = mkdtempSync(join(tmpdir(), "muni-catalog-"));
    const exercisesPath = join(dir, "exercises.json");
    writeFileSync(exercisesPath, JSON.stringify(exercises));
    try {
      const output = execFileSync(process.execPath, [VALIDATOR, exercisesPath, SPEC_MUSCLES], {
        encoding: "utf8",
        stdio: "pipe",
      });
      return { ok: true, output };
    } catch (error) {
      const failed = error as { stderr?: string; stdout?: string };
      return { ok: false, output: `${failed.stdout ?? ""}${failed.stderr ?? ""}` };
    }
  };
  const base = JSON.parse(readFileSync(SPEC_CATALOG, "utf8")) as {
    version: number;
    locale: string;
    exercises: Record<string, unknown>[];
  };
  const withEntries = (patch: (exercises: Record<string, unknown>[]) => void) => {
    const doc = structuredClone(base);
    patch(doc.exercises);
    return doc;
  };
  const find = (exercises: Record<string, unknown>[], id: string) =>
    exercises.find((e) => e.id === id)!;

  it("accepts the bundled catalog", () => {
    expect(run(base).ok).toBe(true);
  });

  it("rejects an unknown load", () => {
    const result = run(withEntries((list) => (find(list, "pompes").load = "elastic")));
    expect(result.ok).toBe(false);
    expect(result.output).toMatch(/load/);
  });

  it("rejects an unknown measure", () => {
    const result = run(withEntries((list) => (find(list, "pompes").measure = "distance")));
    expect(result.ok).toBe(false);
  });

  it("rejects a harder variant that does not exist", () => {
    const result = run(
      withEntries((list) => (find(list, "pompes").harderVariantId = "pompes-lunaires")),
    );
    expect(result.ok).toBe(false);
    expect(result.output).toMatch(/pompes-lunaires/);
  });

  it("rejects a variant cycle", () => {
    const result = run(
      withEntries((list) => (find(list, "pompes-declivees").harderVariantId = "pompes-inclinees")),
    );
    expect(result.ok).toBe(false);
    expect(result.output).toMatch(/cycle/);
  });
});

describe("re-seed on the version bump", () => {
  function memoryStore(version: number | undefined, entries: StoredCatalogExercise[] = []) {
    let stored = version;
    const rows = new Map(entries.map((e) => [e.id, e]));
    const store: FitnessExerciseCatalogStore = {
      getVersion: async () => stored,
      setVersion: async (v) => {
        stored = v;
      },
      list: async () => [...rows.values()],
      upsertMany: async (list) => {
        for (const e of list) rows.set(e.id, e);
      },
      getById: async (id) => rows.get(id),
    };
    return store;
  }

  it("replaces a version 1 catalog stored on the device with version 2", async () => {
    const v1 = { ...catalogEntries.assisted, load: undefined, harderVariantId: undefined };
    const store = memoryStore(1, [{ ...v1, catalogVersion: 1 } as StoredCatalogExercise]);
    const doc = exerciseCatalogDocumentSchema.parse(JSON.parse(readFileSync(SPEC_CATALOG, "utf8")));
    await seedExerciseCatalogIfNeeded({ catalog: store, loadExercises: async () => doc });
    expect(await store.getVersion()).toBe(2);
    const assisted = await store.getById("tractions-assistees");
    expect(assisted).toMatchObject({ load: "assisted", catalogVersion: 2 });
  });

  it("leaves a catalog already at version 2 alone", async () => {
    const store = memoryStore(2);
    let loaded = 0;
    await seedExerciseCatalogIfNeeded({
      catalog: store,
      loadExercises: async () => {
        loaded += 1;
        return { version: 2, locale: "fr", exercises: [] };
      },
    });
    expect(await store.list()).toEqual([]);
    expect(loaded).toBe(1);
  });
});
