import { z } from "zod";

import { addDays } from "./composition-day";

/** Where a piece is (022 FR-001), in order. `sound_design` is optional. */
export const COMPOSITION_STAGES = [
  "idea",
  "development",
  "sound_design",
  "arrangement",
  "mixing",
  "mastering",
  "released",
] as const;
export type CompositionStage = (typeof COMPOSITION_STAGES)[number];

export const compositionStageSchema = z.enum(COMPOSITION_STAGES);

export const OPTIONAL_STAGES: ReadonlySet<CompositionStage> = new Set(["sound_design"]);

/** The stages a session can work on (every stage but « Sorti »). */
export const WORKING_STAGES = COMPOSITION_STAGES.slice(0, 6) as readonly Exclude<
  CompositionStage,
  "released"
>[];

/** 0 for idea … 6 for released, −1 for none; « closest to release » sorts by rank, descending. */
export function stageRank(stage: CompositionStage | null): number {
  return stage === null ? -1 : COMPOSITION_STAGES.indexOf(stage);
}

/**
 * « Étape suivante » (research R2): the next stage, skipping optional ones; « Idée » for a row
 * without a stage; null from « Master » on, since « Sorti » asks for its date.
 */
export function nextStage(stage: CompositionStage | null): CompositionStage | null {
  if (stage === null) return "idea";
  if (stage === "mastering" || stage === "released") return null;
  for (let rank = stageRank(stage) + 1; rank < COMPOSITION_STAGES.length; rank++) {
    const candidate = COMPOSITION_STAGES[rank]!;
    if (!OPTIONAL_STAGES.has(candidate)) return candidate;
  }
  return null;
}

/** The statuses 022 writes; the stored legacy `idea` stays valid and reads as `in_progress`. */
export const LIFE_STATUSES = ["in_progress", "paused", "finished", "archived"] as const;
export type LifeStatus = (typeof LIFE_STATUSES)[number];

type StoredStatus = LifeStatus | "idea";

export function effectiveStatus(status: StoredStatus): LifeStatus {
  return status === "idea" ? "in_progress" : status;
}

/** A pre-022 row with the status `idea` reads « Idée »; any other row without a stage, none. */
export function effectiveStage(row: {
  status: StoredStatus;
  stage: CompositionStage | null;
}): CompositionStage | null {
  return row.stage ?? (row.status === "idea" ? "idea" : null);
}

/**
 * The composition as 022 reads it, never stored (data-model § Effective read). `started`: it has
 * a session (old notes included), or its stage is none or past « Idée ».
 */
export function compositionState(
  row: { status: StoredStatus; stage: CompositionStage | null },
  hasSession = false,
): { status: LifeStatus; stage: CompositionStage | null; started: boolean } {
  const stage = effectiveStage(row);
  return {
    status: effectiveStatus(row.status),
    stage,
    started: hasSession || stage !== "idea",
  };
}

/** A release date may be up to a year ahead: a release scheduled with the distributor. */
export const RELEASE_MAX_DAYS_AHEAD = 365;

/** FR-007a: a release date after today reads « Sortie prévue le … » until that day. */
export function isReleasePlanned(releasedOn: string | null, today: string): boolean {
  return releasedOn !== null && releasedOn > today;
}

/** « Sorti » finishes the piece on the earlier of its release date and today (FR-007). */
export function releaseFinishedAt(releasedOn: string, today: string): string {
  return releasedOn < today ? releasedOn : today;
}

/** The client passes its Paris day, the server its Paris day + 1 (contract § 1c). */
export function validateReleaseDate(releasedOn: string, today: string): string | null {
  return releasedOn > addDays(today, RELEASE_MAX_DAYS_AHEAD) ? "release date too far" : null;
}
