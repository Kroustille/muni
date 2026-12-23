"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import {
  defaultStepKg,
  loadTypeOf,
  measureOf,
  type ExerciseCatalogEntry,
} from "@/domain/fitness/catalog";
import { hasTarget } from "@/domain/fitness/exercise-target";
import type { LastPerformance } from "@/domain/fitness/last-performance";
import { setRowLayout, type SetField, type SetRowLayout } from "@/domain/fitness/set-input-layout";
import { placeholdersForSets, type SetPlaceholder } from "@/domain/fitness/set-placeholders";
import type { LoggedExercise, SetRow } from "@/domain/fitness/workout-log";
import { t } from "@/i18n";
import { formatDuration, formatNumberFr, formatTargetSummary } from "./fitness-format";
import { columnTitle, setGridColumns, SetRowView } from "./set-row";

/** « 60 × 12 », « 12 », « 45 s » or « — » for last time's set at this place. */
function previousText(set: SetRow | undefined, layout: SetRowLayout): string {
  if (set === undefined) return t("fitness.workout.previousNone");
  if (layout.kind === "timed" || layout.kind === "cardio") {
    return set.durationSeconds === undefined
      ? t("fitness.workout.previousNone")
      : formatDuration(set.durationSeconds);
  }
  if (set.reps === undefined) return t("fitness.workout.previousNone");
  if (set.chargeKg !== undefined && set.chargeKg > 0 && layout.chargeRole !== null) {
    return t("fitness.workout.previousValue", {
      load: formatNumberFr(set.chargeKg),
      reps: set.reps,
    });
  }
  return String(set.reps);
}

export type ExerciseCardProps = {
  exercise: LoggedExercise;
  /** Its place among the exercises, for the test id of an exercise done twice. */
  testSuffix: string;
  entry: ExerciseCatalogEntry | undefined;
  name: string;
  last: LastPerformance | null;
  personalRecord: boolean;
  /** The séance's note for this exercise (FR-029). */
  templateNote?: string;
  /** 028: « Note du jour », edited where it is read; the plain note without it. */
  dayNote?: ReactNode;
  /** Where « ⋯ » is while editing. */
  corner?: ReactNode;
  editable: boolean;
  /** Phase 8: « Prêt à progresser : 62,5 kg ? ». */
  suggestion?: ReactNode;
  onSetChange: (
    setIndex: number,
    next: SetRow,
    field: SetField,
    placeholder: SetPlaceholder,
  ) => void;
  onCommit: () => void;
  onToggleDone: (setIndex: number, placeholder: SetPlaceholder) => void;
  onAddSet: () => void;
  onSetMenu: (setIndex: number) => void;
  onDeleteSet: (setIndex: number) => void;
  onMenu: () => void;
};

/** One exercise of a workout (019 ui-routes § Workout, FR-021 to FR-029, FR-040). */
export function ExerciseCard({
  exercise,
  testSuffix,
  entry,
  name,
  last,
  personalRecord,
  templateNote,
  dayNote,
  corner,
  editable,
  suggestion,
  onSetChange,
  onCommit,
  onToggleDone,
  onAddSet,
  onSetMenu,
  onDeleteSet,
  onMenu,
}: ExerciseCardProps) {
  const [expanded, setExpanded] = useState(false);
  const target = exercise.target ?? {};
  const addedWeight =
    (target.loadKg ?? 0) > 0 || exercise.sets.some((set) => (set.chargeKg ?? 0) > 0);
  const layout = setRowLayout(entry, { addedWeight });
  const kind = { loadType: loadTypeOf(entry), measure: measureOf(entry) };
  const placeholders = placeholdersForSets({ ...kind, sets: exercise.sets, target, last });
  const stepKg = target.loadStepKg ?? defaultStepKg(entry);
  const targetText = hasTarget(target) ? formatTargetSummary(target, kind) : "";
  // Each row's place among the work sets (-1 for a warm-up), for « 2 » and « Précédent ».
  const workIndexes = exercise.sets.reduce<number[]>((acc, set) => {
    const done = acc.filter((index) => index >= 0).length;
    return [...acc, set.warmup === true ? -1 : done];
  }, []);

  return (
    <section
      className="rounded-card bg-carte p-3 shadow-carte"
      data-testid={`fitness-exercise-block-${exercise.exerciseId}`}
      data-index={testSuffix}
    >
      <div className="@container">
        <div className="flex items-start gap-2 @max-[16rem]:flex-wrap @max-[16rem]:justify-end">
          <div className="min-w-0 flex-1 @max-[16rem]:basis-full">
            <h2 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
              <Link
                href={`/fitness/exercises/${encodeURIComponent(exercise.exerciseId)}/progression`}
                className="inline-flex min-h-11 items-center text-encre hover:underline"
              >
                {name}
              </Link>
              {personalRecord ? (
                <span
                  className="rounded-full bg-plume-pale px-2 py-0.5 font-sans text-xs font-semibold text-plume"
                  data-testid="fitness-pr-badge"
                >
                  {t("fitness.workout.prBadge")}
                </span>
              ) : null}
            </h2>
            {targetText !== "" ? (
              <p className="mt-0.5 text-sm text-sourdine" data-testid="fitness-exercise-target">
                {t("fitness.workout.targetChip", { summary: targetText })}
              </p>
            ) : null}
            {target.restSeconds !== undefined && target.restSeconds > 0 ? (
              <p className="text-sm text-sourdine" data-testid="fitness-exercise-rest">
                {t("fitness.rest.info", {
                  duration: formatDuration(target.restSeconds),
                })}
              </p>
            ) : null}
            {suggestion}
            {templateNote ? (
              <p className="mt-1 font-voice text-sm wrap-anywhere text-encre">{templateNote}</p>
            ) : null}
            {dayNote ??
              (exercise.note ? (
                <p
                  className="mt-1 font-voice text-sm wrap-anywhere whitespace-pre-wrap text-encre"
                  data-testid="fitness-exercise-note"
                >
                  {exercise.note}
                </p>
              ) : null)}
          </div>
          {editable ? (
            <IconButton
              label={t("fitness.workout.exerciseMenu")}
              icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
              data-testid="fitness-exercise-menu"
              onClick={onMenu}
            />
          ) : (
            corner
          )}
        </div>

        {exercise.sets.length > 0 ? (
          <div
            aria-hidden
            className="mt-2 grid gap-1.5 px-1 text-center text-xs font-semibold text-sourdine @max-[16rem]:hidden"
            style={{ gridTemplateColumns: setGridColumns(layout.fields.length, layout.numbered) }}
          >
            {layout.numbered ? <span>{t("fitness.workout.col.set")}</span> : null}
            <span className="truncate @max-[18rem]:hidden">
              {t("fitness.workout.col.previous")}
            </span>
            <span className="hidden @max-[18rem]:block">
              {t("fitness.workout.col.previousShort")}
            </span>
            {layout.fields.map((field) => (
              <span key={field} className="truncate">
                {columnTitle(field, layout)}
              </span>
            ))}
            <span>{t("fitness.workout.col.done")}</span>
          </div>
        ) : (
          <p className="mt-2 text-sm text-sourdine">{t("fitness.workout.noSets")}</p>
        )}

        <div className="mt-1 flex flex-col gap-1">
          {exercise.sets.map((set, setIndex) => {
            const placeholder = placeholders[setIndex] ?? {};
            const workIndex = workIndexes[setIndex] ?? -1;
            const lastSet = workIndex < 0 ? undefined : last?.sets[workIndex];
            return (
              <SetRowView
                key={setIndex}
                set={set}
                number={workIndex + 1}
                layout={layout}
                expanded={expanded}
                placeholder={placeholder}
                previous={previousText(lastSet, layout)}
                stepKg={stepKg}
                editable={editable}
                onChange={(next, field) => onSetChange(setIndex, next, field, placeholder)}
                onCommit={onCommit}
                onToggleDone={() => onToggleDone(setIndex, placeholder)}
                onMenu={() => onSetMenu(setIndex)}
                onSwipeDelete={() => onDeleteSet(setIndex)}
              />
            );
          })}
        </div>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          {editable ? (
            <Button variant="quiet" size="sm" data-testid="fitness-add-set" onClick={onAddSet}>
              {t("fitness.workout.addSetShort")}
            </Button>
          ) : (
            <span />
          )}
          {layout.folded.length > 0 && exercise.sets.length > 0 ? (
            <Button
              variant="quiet"
              size="sm"
              aria-expanded={expanded}
              data-testid="fitness-exercise-more"
              onClick={() => setExpanded((current) => !current)}
            >
              {expanded ? t("fitness.workout.less") : t("fitness.workout.more")}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
