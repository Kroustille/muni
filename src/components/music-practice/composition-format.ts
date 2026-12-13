import type { CompositionRowMeta } from "@/application/music-practice/composition-list-view";
import type { CompositionApproach } from "@/domain/music-practice/composition-approaches";
import type { ChecklistEntry } from "@/domain/music-practice/composition-checklist";
import type { CompositionStage, LifeStatus } from "@/domain/music-practice/composition-stage";
import { t, type MessageKey } from "@/i18n";
import { formatCalendarDateFr, formatDaysAgoFr } from "@/i18n/format";

export const COMPOSITIONS_HREF = "/music-practice/compositions";

export function compositionHref(id: string, session?: "start" | "end"): string {
  const base = `${COMPOSITIONS_HREF}/${id}`;
  return session === undefined ? base : `${base}?session=${session}`;
}

/** `{name}` placeholders filled in order of the given params. */
export function fill(template: string, params: Record<string, string | number>): string {
  return Object.entries(params).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template,
  );
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase("fr") + text.slice(1);
}

const STAGE_KEYS: Record<CompositionStage, MessageKey> = {
  idea: "musicPractice.stage.idea",
  development: "musicPractice.stage.development",
  sound_design: "musicPractice.stage.sound_design",
  arrangement: "musicPractice.stage.arrangement",
  mixing: "musicPractice.stage.mixing",
  mastering: "musicPractice.stage.mastering",
  released: "musicPractice.stage.released",
};

const SHORT_STAGE_KEYS: Partial<Record<CompositionStage, MessageKey>> = {
  development: "musicPractice.stage.short.development",
  sound_design: "musicPractice.stage.short.sound_design",
  arrangement: "musicPractice.stage.short.arrangement",
  mixing: "musicPractice.stage.short.mixing",
};

/** « Mixage », or « Étape à choisir » for a row without a stage. */
export function stageLabel(stage: CompositionStage | null): string {
  return stage === null ? t("musicPractice.stage.none") : t(STAGE_KEYS[stage]);
}

/** The stepper's label under each dot. */
export function shortStageLabel(stage: CompositionStage): string {
  const key = SHORT_STAGE_KEYS[stage];
  return key === undefined ? stageLabel(stage) : t(key);
}

const STATUS_KEYS: Record<LifeStatus, MessageKey> = {
  in_progress: "musicPractice.status.composition.in_progress",
  paused: "musicPractice.status.composition.paused",
  finished: "musicPractice.status.composition.finished",
  archived: "musicPractice.status.composition.archived",
};

export function lifeStatusLabel(status: LifeStatus): string {
  return t(STATUS_KEYS[status]);
}

/** « aujourd'hui », « hier », « il y a 3 jours », « le 10 nov. ». */
export function whenLabel(day: string, today: string): string {
  return formatDaysAgoFr(day, today);
}

/** A row's meta line (ui-routes § Compositions list). */
export function rowMetaText(meta: CompositionRowMeta, today: string): string {
  switch (meta.kind) {
    case "lastSession":
      return fill(t("musicPractice.composition.lastSession"), {
        when: whenLabel(meta.day, today),
      });
    case "added":
      return meta.day === null
        ? ""
        : fill(t("musicPractice.composition.addedMeta"), { when: whenLabel(meta.day, today) });
    case "released":
      return fill(t("musicPractice.release.meta"), {
        date: formatCalendarDateFr(meta.date, today),
      });
    case "finished":
      return meta.date === null
        ? lifeStatusLabel("finished")
        : fill(t("musicPractice.finished.meta"), {
            date: formatCalendarDateFr(meta.date, today),
          });
  }
}

/** A checklist item's label: its catalog copy, or the owner's own text. */
export function checklistLabel(entry: ChecklistEntry): string {
  if (entry.label !== null) return entry.label;
  return t(`musicPractice.checklist.${entry.key}` as MessageKey);
}

export function approachName(approach: CompositionApproach): string {
  return t(`musicPractice.approach.${approach}.name` as MessageKey);
}

export function approachText(approach: CompositionApproach): string {
  return t(`musicPractice.approach.${approach}.text` as MessageKey);
}

/** The objective « J'essaie » writes; « Faire une pause » has none. */
export function approachObjective(approach: CompositionApproach): string | null {
  if (approach === "take_break") return null;
  return t(`musicPractice.approach.${approach}.objective` as MessageKey);
}
