"use client";

import { Sparkles } from "lucide-react";
import { useCallback } from "react";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { getFitnessProgressionUseCases } from "@/composition/client";
import type { AppliedSuggestion } from "@/application/fitness/progression";
import { loadTypeOf, measureOf, type ExerciseCatalogEntry } from "@/domain/fitness/catalog";
import type { ProgressionSuggestion, SuggestedTarget } from "@/domain/fitness/progression-rules";
import { t } from "@/i18n";
import {
  fillMessage,
  formatDuration,
  formatKg,
  formatNumberFr,
  formatTargetSummary,
} from "./fitness-format";
import { exerciseName } from "./session-meta";

type Catalog = Map<string, ExerciseCatalogEntry>;

function kindOf(catalog: Catalog, target: SuggestedTarget) {
  const entry = catalog.get(target.exerciseId);
  return { loadType: loadTypeOf(entry), measure: measureOf(entry) };
}

/** « 3 × 8–12 » or « 3 × 15 » without the weight. */
function volume(catalog: Catalog, target: SuggestedTarget): string {
  return formatTargetSummary(target, { ...kindOf(catalog, target), loadType: "none" });
}

const reps = (target: SuggestedTarget) =>
  target.repsMax === undefined ? String(target.reps ?? "") : `${target.reps}–${target.repsMax}`;

/** The sentence of a suggestion (contracts/progression-rules.md copy). */
export function suggestionSentence(suggestion: ProgressionSuggestion, catalog: Catalog): string {
  const { from, to } = suggestion;
  const sets = to.sets ?? 1;
  switch (suggestion.kind) {
    case "set_target":
      return fillMessage(t("fitness.suggest.setTarget"), {
        summary: formatTargetSummary(to, kindOf(catalog, to)),
      });
    case "load_up":
      return kindOf(catalog, to).loadType === "bodyweight"
        ? fillMessage(t("fitness.suggest.addedUp"), {
            load: formatKg(to.loadKg ?? 0),
            sets,
            reps: reps(to),
          })
        : fillMessage(t("fitness.suggest.loadUp"), {
            load: formatKg(to.loadKg ?? 0),
            sets,
            reps: to.reps ?? "",
          });
    case "reps_up":
      return fillMessage(t("fitness.suggest.repsUp"), { sets, reps: reps(to) });
    case "variant":
      return fillMessage(t("fitness.suggest.variant"), {
        from: exerciseName(catalog, from.exerciseId),
        previous: volume(catalog, from),
        to: exerciseName(catalog, to.exerciseId),
        next: volume(catalog, to),
      });
    case "assist_down":
      return (to.loadKg ?? 0) > 0
        ? fillMessage(t("fitness.suggest.assistDown"), { load: formatKg(to.loadKg ?? 0) })
        : t("fitness.suggest.assistNone");
    case "time_up":
      return fillMessage(t("fitness.suggest.timeUp"), {
        sets,
        duration: formatDuration(to.durationSeconds ?? 0),
      });
    default:
      return fillMessage(t("fitness.suggest.deload"), {
        exercise: exerciseName(catalog, from.exerciseId),
        count: suggestion.stalledFor ?? 4,
      });
  }
}

/** « 62,5 kg », « 3 × 17 », « 3 × 50 s » or the variant's name, for the inline chip. */
export function suggestionNext(suggestion: ProgressionSuggestion, catalog: Catalog): string {
  const { to } = suggestion;
  switch (suggestion.kind) {
    case "load_up":
    case "assist_down":
      return formatKg(to.loadKg ?? 0);
    case "variant":
      return exerciseName(catalog, to.exerciseId);
    case "deload":
      return to.loadKg !== undefined
        ? formatKg(to.loadKg)
        : formatTargetSummary(to, kindOf(catalog, to));
    default:
      return formatTargetSummary(to, kindOf(catalog, to)) || formatNumberFr(to.sets ?? 0);
  }
}

export const applyLabel = (suggestion: ProgressionSuggestion) =>
  suggestion.kind === "deload" ? t("fitness.suggest.deloadAction") : t("fitness.suggest.apply");

/** Appliquer with the « Objectif mis à jour » undo toast, and Plus tard. */
export function useSuggestionActions(options: {
  onChange: () => void;
  /** The workout editor's own snapshot update, and its undo. */
  onApplied?: (suggestion: ProgressionSuggestion) => void;
  onUndone?: (suggestion: ProgressionSuggestion) => void;
}) {
  const { showUndo } = useUndoDelete();
  const { onChange, onApplied, onUndone } = options;

  const apply = useCallback(
    async (templateId: string, suggestion: ProgressionSuggestion) => {
      const uc = await getFitnessProgressionUseCases();
      const applied: AppliedSuggestion | undefined = await uc.applySuggestion(
        templateId,
        suggestion,
        { updateWorkout: onApplied === undefined },
      );
      if (applied === undefined) return;
      onApplied?.(suggestion);
      onChange();
      showUndo({
        message: t("fitness.suggest.applied"),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await uc.undoApply(applied);
          onUndone?.(suggestion);
          onChange();
        },
      });
    },
    [onApplied, onChange, onUndone, showUndo],
  );

  const later = useCallback(
    async (templateId: string, suggestion: ProgressionSuggestion) => {
      const uc = await getFitnessProgressionUseCases();
      await uc.dismissSuggestion(templateId, suggestion);
      onChange();
    },
    [onChange],
  );

  return { apply, later };
}

/** One « Pour la prochaine fois » card (019 ui-routes § Finish summary). */
export function SuggestionCard({
  title,
  sentence,
  applyText,
  onApply,
  onLater,
  testId,
}: {
  title: string;
  sentence: string;
  applyText: string;
  onApply: () => void;
  onLater?: () => void;
  testId: string;
}) {
  return (
    <li className="rounded-control border border-trait bg-carte p-3" data-testid={testId}>
      <p className="surtitre">{title}</p>
      <p className="mt-1 text-encre">{sentence}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="quiet" size="sm" data-testid="fitness-suggestion-apply" onClick={onApply}>
          {applyText}
        </Button>
        {onLater ? (
          <Button
            variant="quiet"
            size="sm"
            className="text-sourdine"
            data-testid="fitness-suggestion-later"
            onClick={onLater}
          >
            {t("fitness.suggest.later")}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/** The small sheet behind « Progression possible » and « Prêt à progresser ». */
export function SuggestionSheet({
  open,
  title,
  sentence,
  applyText,
  onApply,
  onLater,
  onClose,
}: {
  open: boolean;
  title: string;
  sentence: string;
  applyText: string;
  onApply: () => void;
  onLater: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      testId="fitness-suggestion-sheet"
      footer={
        <div className="flex flex-col gap-2">
          <Button
            fullWidth
            data-testid="fitness-suggestion-apply"
            onClick={() => {
              onClose();
              onApply();
            }}
          >
            {applyText}
          </Button>
          <Button
            variant="quiet"
            fullWidth
            data-testid="fitness-suggestion-later"
            onClick={() => {
              onClose();
              onLater();
            }}
          >
            {t("fitness.suggest.later")}
          </Button>
        </div>
      }
    >
      <p className="pb-2 text-encre">{sentence}</p>
    </Sheet>
  );
}

/** « Progression possible » / « Prêt à progresser : 62,5 kg ? » as a quiet chip button. */
export function SuggestionChip({
  label,
  onOpen,
  testId,
}: {
  label: string;
  onOpen: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-plume-pale px-3 text-sm font-semibold text-plume"
      data-testid={testId}
      onClick={onOpen}
    >
      <Sparkles className="size-4" strokeWidth={2} aria-hidden />
      {label}
    </button>
  );
}
