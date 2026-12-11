import { loadTypeOf, measureOf, type ExerciseCatalogEntry } from "@/domain/fitness/catalog";

const LOAD_BEARING_EQUIPMENT = new Set(["barre", "haltères", "machine", "câble", "kettlebell"]);

/** An input of a set row. `duration` is typed in minutes, `seconds` in seconds. */
export type SetField = "reps" | "charge" | "duration" | "seconds" | "rpe" | "distanceNote";

export type SetInputLayout = {
  visibleFields: SetField[];
  collapsedFields: SetField[];
};

export function isLoadBearingStrength(entry: ExerciseCatalogEntry): boolean {
  if (entry.modality !== "strength") return false;
  return entry.equipment.some((e) => LOAD_BEARING_EQUIPMENT.has(e));
}

/** The 008 editor's layout, kept until the 019 editor replaces it (T1947). */
export function resolveSetInputLayout(entry: ExerciseCatalogEntry | undefined): SetInputLayout {
  if (entry === undefined) {
    return {
      visibleFields: ["reps", "charge", "duration", "rpe"],
      collapsedFields: [],
    };
  }

  if (entry.modality === "cardio" || entry.modality === "mobility") {
    return {
      visibleFields: ["duration", "rpe"],
      collapsedFields: ["reps", "charge", "distanceNote"],
    };
  }

  if (isLoadBearingStrength(entry)) {
    return {
      visibleFields: ["reps", "charge", "duration", "rpe"],
      collapsedFields: [],
    };
  }

  return {
    visibleFields: ["reps", "rpe", "duration"],
    collapsedFields: ["charge"],
  };
}

/** 019 set row (FR-021). */
export type SetRowLayout = {
  kind: "loaded" | "bodyweight" | "assisted" | "timed" | "cardio";
  /** « # » (« É » for a warm-up); cardio rows have none. */
  numbered: boolean;
  /** « Précédent ». */
  previous: boolean;
  /** The inputs before ✓, in order. */
  fields: SetField[];
  /** What the weight means: « kg », « Lest » or « Assistance »; null without one. */
  chargeRole: "weight" | "added" | "assistance" | null;
  /** Behind « Plus ». */
  folded: SetField[];
};

/**
 * The set row of an exercise, by load type and measure: loaded # · Précédent · kg · Rép. · ✓;
 * bodyweight # · Précédent · Rép. · ✓ with « Lest » folded away (out when `addedWeight`);
 * assisted # · Précédent · Assistance · Rép. · ✓; timed # · Précédent · Durée · ✓; cardio
 * Durée (min) · Distance / note · ✓. RPE is always behind « Plus ». An exercise missing from
 * the catalog reads as loaded.
 */
export function setRowLayout(
  entry: ExerciseCatalogEntry | undefined,
  options: { addedWeight?: boolean } = {},
): SetRowLayout {
  const load = loadTypeOf(entry);
  const measure = measureOf(entry);

  if (entry?.modality === "cardio") {
    return {
      kind: "cardio",
      numbered: false,
      previous: true,
      fields: ["duration", "distanceNote"],
      chargeRole: null,
      folded: ["rpe"],
    };
  }

  const charge = (role: SetRowLayout["chargeRole"]) => ({ chargeRole: role });
  const lest = (main: SetField[]) =>
    options.addedWeight === true
      ? { fields: ["charge", ...main] as SetField[], folded: ["rpe"] as SetField[] }
      : { fields: main, folded: ["charge", "rpe"] as SetField[] };
  const base = { numbered: true, previous: true };

  if (measure === "time") {
    if (load === "none") {
      return { kind: "timed", ...base, fields: ["seconds"], ...charge(null), folded: ["rpe"] };
    }
    if (load === "bodyweight")
      return { kind: "timed", ...base, ...lest(["seconds"]), ...charge("added") };
    return {
      kind: "timed",
      ...base,
      fields: ["charge", "seconds"],
      ...charge(load === "assisted" ? "assistance" : "weight"),
      folded: ["rpe"],
    };
  }

  switch (load) {
    case "bodyweight":
      return { kind: "bodyweight", ...base, ...lest(["reps"]), ...charge("added") };
    case "assisted":
      return {
        kind: "assisted",
        ...base,
        fields: ["charge", "reps"],
        ...charge("assistance"),
        folded: ["rpe"],
      };
    case "none":
      return { kind: "bodyweight", ...base, fields: ["reps"], ...charge(null), folded: ["rpe"] };
    default:
      return {
        kind: "loaded",
        ...base,
        fields: ["charge", "reps"],
        ...charge("weight"),
        folded: ["rpe"],
      };
  }
}
