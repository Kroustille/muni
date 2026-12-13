import { z } from "zod";

import {
  COMPOSITION_STAGES,
  compositionStageSchema,
  type CompositionStage,
} from "./composition-stage";

/**
 * Default checklist items per stage (research R3, data-model § Checklist catalog). Keys are stable
 * forever; labels live in `fr.json` under `musicPractice.checklist.{key}`. « Sorti » has none.
 */
export const CHECKLIST_CATALOG: Readonly<Record<CompositionStage, readonly string[]>> = {
  idea: ["idea.motif", "idea.tempo_key", "idea.first_loop"],
  development: [
    "development.melody",
    "development.chords",
    "development.drums",
    "development.bass",
    "development.chorus_loop",
  ],
  sound_design: ["sound_design.lead", "sound_design.textures", "sound_design.transition_fx"],
  arrangement: [
    "arrangement.structure",
    "arrangement.intro_outro",
    "arrangement.transitions",
    "arrangement.variations",
  ],
  mixing: ["mixing.levels", "mixing.low_end", "mixing.space", "mixing.other_speakers"],
  mastering: [
    "mastering.loudness",
    "mastering.fresh_ears",
    "mastering.export",
    "mastering.release_info",
  ],
  released: [],
};

export type ChecklistKey = string;

export const OWN_ITEMS_PER_STAGE = 5;
export const OWN_LABEL_MAX = 80;

const ownItemSchema = z.looseObject({
  id: z.string().min(1),
  stage: compositionStageSchema,
  label: z.string(),
});

/**
 * Ticked keys (default keys or own item ids) and the owner's own items. Merged whole (LWW). Loose:
 * keys added by a later version survive a rewrite, and ticked keys this version does not know are
 * kept and never shown.
 */
export const compositionChecklistSchema = z.looseObject({
  done: z.array(z.string()),
  own: z.array(ownItemSchema),
});

export type ChecklistOwnItem = { id: string; stage: CompositionStage; label: string };
export type CompositionChecklist = z.infer<typeof compositionChecklistSchema>;

export function emptyChecklist(): CompositionChecklist {
  return { done: [], own: [] };
}

/** Ticks or unticks `key`; nothing else changes (FR-014). */
export function toggleChecklistItem(
  checklist: CompositionChecklist,
  key: ChecklistKey,
): CompositionChecklist {
  const done = checklist.done.includes(key)
    ? checklist.done.filter((entry) => entry !== key)
    : [...checklist.done, key];
  return { ...checklist, done };
}

/** Problems of an own item list, or null (FR-016). */
export function validateChecklist(checklist: CompositionChecklist): string | null {
  const ids = new Set<string>();
  const perStage = new Map<string, number>();
  for (const item of checklist.own) {
    if (
      !(COMPOSITION_STAGES as readonly string[]).includes(item.stage) ||
      item.stage === "released"
    ) {
      return "checklist own item on a stage without a checklist";
    }
    const label = item.label.trim();
    if (label.length < 1 || label.length > OWN_LABEL_MAX) {
      return "checklist own item label must be 1–80 characters";
    }
    if (ids.has(item.id)) return "checklist own item ids must be unique";
    ids.add(item.id);
    const count = (perStage.get(item.stage) ?? 0) + 1;
    if (count > OWN_ITEMS_PER_STAGE) return "checklist allows 5 own items per stage";
    perStage.set(item.stage, count);
  }
  return null;
}

/** Adds an own item to a stage; throws when the stage is full, the label empty or too long. */
export function addOwnItem(
  checklist: CompositionChecklist,
  item: ChecklistOwnItem,
): CompositionChecklist {
  const next = {
    ...checklist,
    own: [...checklist.own, { id: item.id, stage: item.stage, label: item.label.trim() }],
  };
  const error = validateChecklist(next);
  if (error !== null) throw new Error(error);
  return next;
}

/** Deletes an own item and its tick. */
export function removeOwnItem(checklist: CompositionChecklist, id: string): CompositionChecklist {
  return {
    ...checklist,
    own: checklist.own.filter((item) => item.id !== id),
    done: checklist.done.filter((key) => key !== id),
  };
}

export type ChecklistEntry = {
  key: ChecklistKey;
  /** Own items carry the owner's text; default items are labelled by their key. */
  label: string | null;
  own: boolean;
  done: boolean;
};

/** The items of `stage`: defaults first, then own items in the order they were added. */
export function stageItems(
  checklist: CompositionChecklist,
  stage: CompositionStage,
): ChecklistEntry[] {
  const done = new Set(checklist.done);
  return [
    ...CHECKLIST_CATALOG[stage].map((key) => ({
      key,
      label: null,
      own: false,
      done: done.has(key),
    })),
    ...checklist.own
      .filter((item) => item.stage === stage)
      .map((item) => ({ key: item.id, label: item.label, own: true, done: done.has(item.id) })),
  ];
}

/** « {done} sur {total} » of a stage (FR-015). */
export function stageProgress(
  checklist: CompositionChecklist,
  stage: CompositionStage,
): { done: number; total: number } {
  const items = stageItems(checklist, stage);
  return { done: items.filter((item) => item.done).length, total: items.length };
}

export function ownItemCount(checklist: CompositionChecklist, stage: CompositionStage): number {
  return checklist.own.filter((item) => item.stage === stage).length;
}
