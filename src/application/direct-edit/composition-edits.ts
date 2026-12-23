import type { MusicComposition } from "@/domain/music-composition";
import {
  addOwnItem,
  removeOwnItem,
  toggleChecklistItem,
  type ChecklistOwnItem,
} from "@/domain/music-practice/composition-checklist";
import type { CompositionStage, LifeStatus } from "@/domain/music-practice/composition-stage";

import type { CompositionPatch, RestorableCompositionFields } from "../music-practice/composition";
import type { FieldEdit } from "./types";

/** What a composition's page writes (028), by the rules of 022: the same gesture, the same row. */
export type CompositionFieldEdit = Extract<FieldEdit, { owner: { kind: "composition" } }>;

/** `change` may run twice: a pure function. */
export const compositionEdit = (
  id: string,
  change: (current: MusicComposition) => CompositionPatch,
): CompositionFieldEdit => ({ owner: { kind: "composition", id }, change });

export const stageEdit = (id: string, stage: Exclude<CompositionStage, "released">) =>
  compositionEdit(id, () => ({ stage }));
/** « Sorti » and its date, or that date alone. */
export const releaseEdit = (id: string, releasedOn: string) =>
  compositionEdit(id, () => ({ stage: "released", releasedOn }));
export const statusEdit = (id: string, status: LifeStatus) =>
  compositionEdit(id, () => ({ status }));
export const finishedAtEdit = (id: string, finishedAt: string) =>
  compositionEdit(id, () => ({ finishedAt }));

export const checklistItemEdit = (id: string, key: string) =>
  compositionEdit(id, ({ checklist }) => ({ checklist: toggleChecklistItem(checklist, key) }));
export const ownItemEdit = (id: string, item: ChecklistOwnItem) =>
  compositionEdit(id, ({ checklist }) => ({ checklist: addOwnItem(checklist, item) }));
export const ownItemRemovalEdit = (id: string, ownId: string) =>
  compositionEdit(id, ({ checklist }) => ({ checklist: removeOwnItem(checklist, ownId) }));

/** Written and undone together (FR-016). */
const GROUPS = [
  ["stage", "releasedOn"],
  ["status", "finishedAt"],
] as const satisfies readonly (readonly (keyof MusicComposition)[])[];

/**
 * What « Annuler » adds to the values it puts back: the whole of each group they touch, and when
 * each field had last changed, so that undoing is no activity (022 FR-062).
 */
export function compositionUndoValues(
  before: MusicComposition,
  values: Readonly<Record<string, unknown>>,
): RestorableCompositionFields {
  const groups = GROUPS.filter((fields) => fields.some((field) => field in values)).flat();
  const fields = new Set([...Object.keys(values), ...groups]);
  return {
    ...Object.fromEntries(groups.map((field) => [field, before[field]])),
    fieldsUpdatedAt: Object.fromEntries(
      [...fields].map((field) => [field, before.fieldsUpdatedAt[field] ?? null]),
    ),
  };
}
