"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { FitnessWorkoutLog, LoggedExercise, SetRow } from "@/domain/fitness/workout-log";
import { resolveSetInputLayout, type SetField } from "@/domain/fitness/set-input-layout";
import { formatSetField, readRecoveryInput, readSetFieldInput } from "@/domain/fitness/field-input";
import { ExercisePicker } from "@/components/fitness/exercise-picker";
import {
  exerciseNameFromCatalog,
  useExerciseCatalogMap,
} from "@/components/fitness/use-exercise-catalog";
import { rememberExerciseId } from "@/application/fitness/recent-exercises";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

type WorkoutLogEditorProps = {
  /** The editor owns the sets once mounted: give it `key={workout.id}`. */
  workout: FitnessWorkoutLog;
  prExerciseIds: Set<string>;
  onUpdate: (loggedExercises: LoggedExercise[]) => void;
  onComplete: () => void;
  onAbandon: () => void;
  onRecovery?: (recovery: FitnessWorkoutLog["recovery"]) => void;
};

function fieldLabel(field: SetField): string {
  switch (field) {
    case "reps":
      return t("fitness.workout.reps");
    case "charge":
      return t("fitness.workout.charge");
    case "duration":
      return t("fitness.workout.duration");
    case "distanceNote":
      return t("fitness.workout.distanceNote");
    default:
      return t("fitness.workout.rpe");
  }
}

/** What a field accepts, said when the value typed does not fit. */
function fieldHint(field: SetField): string {
  switch (field) {
    case "reps":
      return t("fitness.workout.hint.reps");
    case "charge":
      return t("fitness.workout.hint.charge");
    case "duration":
      return t("fitness.workout.hint.duration");
    case "distanceNote":
      return t("fitness.workout.hint.distanceNote");
    default:
      return t("fitness.workout.hint.rpe");
  }
}

/** The keypad each field opens: whole numbers, decimals (comma) or text. */
const INPUT_MODE: Record<SetField, "numeric" | "decimal" | "text"> = {
  reps: "numeric",
  rpe: "numeric",
  charge: "decimal",
  duration: "decimal",
  seconds: "numeric",
  distanceNote: "text",
};

const DISTANCE_NOTE_MAX = 500;

const sameSet = (a: SetRow, b: SetRow) => JSON.stringify(a) === JSON.stringify(b);

export function WorkoutLogEditor({
  workout,
  prExerciseIds,
  onUpdate,
  onComplete,
  onAbandon,
  onRecovery,
}: WorkoutLogEditorProps) {
  const baseId = useId();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const catalogById = useExerciseCatalogMap();
  const [loggedExercises, setLoggedExercises] = useState(workout.loggedExercises);
  const [expandedSets, setExpandedSets] = useState<Set<string>>(() => new Set());
  // What is typed in each field, as typed: a value a field refuses stays on screen with its
  // hint and is never saved; the set keeps its last valid value.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [recovery, setRecovery] = useState(workout.recovery);
  const [energyTyped, setEnergyTyped] = useState<string | null>(null);
  const energyRefused = energyTyped !== null && !readRecoveryInput(null, "energy", energyTyped).ok;

  const commitLoggedExercises = (next: LoggedExercise[]) => {
    setLoggedExercises(next);
    onUpdate(next);
  };

  const updateExercise = (index: number, exercise: LoggedExercise) => {
    const next = [...loggedExercises];
    next[index] = exercise;
    commitLoggedExercises(next);
  };

  const addSet = (index: number) => {
    const exercise = loggedExercises[index];
    if (exercise === undefined) return;
    updateExercise(index, { ...exercise, sets: [...exercise.sets, {}] });
  };

  const setKey = (exIndex: number, setIndex: number) => `${exIndex}-${setIndex}`;
  const fieldKey = (exIndex: number, setIndex: number, field: SetField) =>
    `${exIndex}-${setIndex}-${field}`;
  const isRefused = (key: string, field: SetField) =>
    typed[key] !== undefined && !readSetFieldInput({}, field, typed[key]).ok;

  const toggleExpanded = (key: string) => {
    setExpandedSets((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const typeInField = (exIndex: number, setIndex: number, field: SetField, value: string) => {
    setTyped((prev) => ({ ...prev, [fieldKey(exIndex, setIndex, field)]: value }));
    const exercise = loggedExercises[exIndex];
    const set = exercise?.sets[setIndex];
    if (exercise === undefined || set === undefined) return;
    const read = readSetFieldInput(set, field, value);
    if (!read.ok || sameSet(read.set, set)) return;
    const sets = [...exercise.sets];
    sets[setIndex] = read.set;
    updateExercise(exIndex, { ...exercise, sets });
  };

  /** Leaving a valid field shows the stored value again (« 42.5 » reads « 42,5 »). */
  const leaveField = (key: string, field: SetField) => {
    setTyped((prev) => {
      const value = prev[key];
      if (value === undefined || !readSetFieldInput({}, field, value).ok) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const renderField = (field: SetField, set: SetRow, exIndex: number, setIndex: number) => {
    const label = fieldLabel(field);
    const key = fieldKey(exIndex, setIndex, field);
    const refused = isRefused(key, field);
    const hintId = `${baseId}-${key}-hint`;
    return (
      <label key={field} className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted">{label}</span>
        <input
          type="text"
          inputMode={INPUT_MODE[field]}
          pattern={INPUT_MODE[field] === "numeric" ? "[0-9]*" : undefined}
          enterKeyHint="next"
          autoComplete="off"
          maxLength={field === "distanceNote" ? DISTANCE_NOTE_MAX : undefined}
          placeholder={label}
          aria-invalid={refused || undefined}
          aria-describedby={refused ? hintId : undefined}
          className={`w-full rounded border px-2 py-1 text-sm ${
            refused ? "border-erreur ring-1 ring-erreur" : "border-border"
          }`}
          value={typed[key] ?? formatSetField(set, field)}
          data-testid={field === "distanceNote" ? undefined : `fitness-set-${field}`}
          onChange={(e) => typeInField(exIndex, setIndex, field, e.target.value)}
          onBlur={() => leaveField(key, field)}
        />
      </label>
    );
  };

  return (
    <div className="space-y-4" data-testid="fitness-workout-editor">
      <h1>{workout.title}</h1>
      {loggedExercises.map((exercise, exIndex) => {
        const layout = resolveSetInputLayout(catalogById.get(exercise.exerciseId));
        const title =
          exercise.nameFrSnapshot || exerciseNameFromCatalog(catalogById, exercise.exerciseId);
        return (
          <section
            key={`${exercise.exerciseId}-${exIndex}`}
            className="rounded-xl border border-border p-3"
            data-testid={`fitness-exercise-block-${exercise.exerciseId}`}
          >
            <div className="mb-2 flex items-center gap-2">
              <h2 className="text-sm font-medium">{title}</h2>
              {prExerciseIds.has(exercise.exerciseId) && (
                <span className="rounded-full bg-plume-pale px-2 py-0.5 text-xs text-plume">
                  {t("fitness.workout.prBadge")}
                </span>
              )}
            </div>
            {exercise.sets.length === 0 && (
              <p className="mb-2 text-xs text-muted">{t("fitness.workout.noSets")}</p>
            )}
            {exercise.sets.map((set, setIndex) => {
              const key = setKey(exIndex, setIndex);
              const expanded = expandedSets.has(key);
              const fields = [...layout.visibleFields, ...(expanded ? layout.collapsedFields : [])];
              const refused = fields.filter((field) =>
                isRefused(fieldKey(exIndex, setIndex, field), field),
              );
              return (
                <div key={setIndex} className="mb-2 space-y-1">
                  <div
                    className="grid gap-2"
                    style={{
                      gridTemplateColumns: `repeat(${Math.max(fields.length, 1)}, minmax(0, 1fr))`,
                    }}
                  >
                    {fields.map((field) => renderField(field, set, exIndex, setIndex))}
                  </div>
                  {refused.map((field) => (
                    <p
                      key={field}
                      id={`${baseId}-${fieldKey(exIndex, setIndex, field)}-hint`}
                      className="text-xs font-medium text-erreur"
                      data-testid="fitness-set-hint"
                    >
                      {fieldHint(field)} {t("fitness.workout.hint.notSaved")}
                    </p>
                  ))}
                  {layout.collapsedFields.length > 0 && (
                    <button
                      type="button"
                      className="text-xs text-plume"
                      onClick={() => toggleExpanded(key)}
                    >
                      {expanded ? "−" : t("fitness.workout.moreFields")}
                    </button>
                  )}
                </div>
              );
            })}
            <button type="button" className="text-xs text-plume" onClick={() => addSet(exIndex)}>
              {t("fitness.workout.addSet")}
            </button>
          </section>
        );
      })}
      <button type="button" className="text-sm text-plume" onClick={() => setPickerOpen(true)}>
        {t("fitness.workout.addExercise")}
      </button>
      {workout.status === "in_progress" ? (
        <div className="flex gap-2">
          <button
            type="button"
            className={buttonClasses({ className: "flex-1" })}
            onClick={() => {
              onComplete();
              if (onRecovery) setShowRecovery(true);
            }}
            data-testid="fitness-workout-complete"
          >
            {t("fitness.action.complete")}
          </button>
          <button
            type="button"
            className={buttonClasses({ variant: "secondary" })}
            onClick={onAbandon}
          >
            {t("fitness.action.abandon")}
          </button>
        </div>
      ) : (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl bg-aube-pale px-3 py-3 text-sm text-encre"
          data-testid="fitness-workout-finished"
        >
          <span className="font-medium">
            {t(
              workout.status === "completed"
                ? "fitness.workout.completedNotice"
                : "fitness.workout.abandonedNotice",
            )}
          </span>
          <Link href="/fitness" className="font-semibold text-plume">
            {t("fitness.workout.backHome")}
          </Link>
        </div>
      )}
      {(showRecovery || workout.status === "completed") && onRecovery && (
        <section
          className="rounded-xl border border-border p-3"
          data-testid="fitness-recovery-sheet"
        >
          <p className="mb-2 text-sm font-medium">{t("fitness.recovery.title")}</p>
          <label className="block text-xs">
            {t("fitness.recovery.energy")}
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              aria-invalid={energyRefused || undefined}
              aria-describedby={energyRefused ? `${baseId}-energy-hint` : undefined}
              className={`mt-1 w-full rounded border px-2 py-1 ${
                energyRefused ? "border-erreur ring-1 ring-erreur" : "border-border"
              }`}
              value={energyTyped ?? (recovery?.energy === undefined ? "" : String(recovery.energy))}
              data-testid="fitness-recovery-energy"
              onChange={(e) => {
                const value = e.target.value;
                setEnergyTyped(value);
                // Emptied means no score (never 0); the other check-in fields are kept.
                const read = readRecoveryInput(recovery, "energy", value);
                if (!read.ok || JSON.stringify(read.recovery) === JSON.stringify(recovery)) return;
                setRecovery(read.recovery);
                onRecovery(read.recovery);
              }}
              onBlur={() => {
                if (energyTyped !== null && !energyRefused) setEnergyTyped(null);
              }}
            />
          </label>
          {energyRefused ? (
            <p
              id={`${baseId}-energy-hint`}
              className="mt-1 text-xs font-medium text-erreur"
              data-testid="fitness-recovery-hint"
            >
              {t("fitness.recovery.hint.energy")} {t("fitness.workout.hint.notSaved")}
            </p>
          ) : null}
        </section>
      )}
      <ExercisePicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(entry) => {
          rememberExerciseId(entry.id);
          commitLoggedExercises([
            ...loggedExercises,
            { exerciseId: entry.id, nameFrSnapshot: entry.nameFr, sets: [{}] },
          ]);
        }}
      />
    </div>
  );
}
