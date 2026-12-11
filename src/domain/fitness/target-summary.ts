import type { LoadType, Measure } from "./catalog";
import type { ExerciseTarget } from "./exercise-target";

/** What a target says, in parts the UI writes out (« 3 × 8–12 · 60 kg · repos 2 min »). */
export type TargetSummaryParts = {
  volume:
    | { kind: "fixed"; sets: number; reps: number }
    | { kind: "range"; sets: number; min: number; max: number }
    | { kind: "time"; sets: number; durationSeconds: number }
    | { kind: "repsOnly"; reps: number }
    | { kind: "rangeOnly"; min: number; max: number }
    | { kind: "timeOnly"; durationSeconds: number }
    | { kind: "sets"; sets: number }
    | null;
  load: { role: "weight" | "added" | "assistance"; kg: number } | null;
  restSeconds: number | null;
};

function volumeOf(target: ExerciseTarget, measure: Measure): TargetSummaryParts["volume"] {
  const sets = target.sets !== undefined && target.sets > 0 ? target.sets : undefined;
  if (measure === "time" && target.durationSeconds !== undefined) {
    return sets === undefined
      ? { kind: "timeOnly", durationSeconds: target.durationSeconds }
      : { kind: "time", sets, durationSeconds: target.durationSeconds };
  }
  if (measure === "reps" && target.reps !== undefined) {
    if (target.repsMax !== undefined) {
      return sets === undefined
        ? { kind: "rangeOnly", min: target.reps, max: target.repsMax }
        : { kind: "range", sets, min: target.reps, max: target.repsMax };
    }
    return sets === undefined
      ? { kind: "repsOnly", reps: target.reps }
      : { kind: "fixed", sets, reps: target.reps };
  }
  return sets === undefined ? null : { kind: "sets", sets };
}

const ROLE: Record<Exclude<LoadType, "none">, "weight" | "added" | "assistance"> = {
  external: "weight",
  bodyweight: "added",
  assisted: "assistance",
};

export function targetSummaryParts(
  target: ExerciseTarget,
  kind: { loadType: LoadType; measure: Measure },
): TargetSummaryParts {
  const load =
    kind.loadType === "none" || target.loadKg === undefined
      ? null
      : { role: ROLE[kind.loadType], kg: target.loadKg };
  return {
    volume: volumeOf(target, kind.measure),
    // « Lest 0 kg » says nothing: no added weight is no load part.
    load: load !== null && load.role === "added" && load.kg === 0 ? null : load,
    restSeconds: target.restSeconds ?? null,
  };
}
