"use client";

import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Ellipsis,
  Flame,
  NotebookPen,
  Plus,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DetailBackLink } from "@/components/DetailBackLink";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { GoneRestore } from "@/components/direct-edit/gone-restore";
import { getOpenField } from "@/components/direct-edit/open-field";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { LinkedSection } from "@/components/links/linked-section";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import {
  getFitnessProgressionUseCases,
  getFitnessSessionTemplateUseCases,
  getFitnessWorkoutUseCases,
} from "@/composition/client";
import type { RowSuggestion } from "@/application/fitness/progression";
import { rememberExerciseId } from "@/application/fitness/recent-exercises";
import { createWorkoutDraft } from "@/application/fitness/workout-draft";
import { createSerialWriter } from "@/application/fitness/serial-writer";
import { localCalendarDate } from "@/application/fitness/today";
import { loadTypeOf, measureOf, type ExerciseCatalogEntry } from "@/domain/fitness/catalog";
import { dayNoteField, dayNoteName, exerciseNames } from "@/domain/fitness/exercise-identity";
import { targetOfRow, type ExerciseTarget } from "@/domain/fitness/exercise-target";
import { lastPerformance } from "@/domain/fitness/last-performance";
import type { ProgressionSuggestion } from "@/domain/fitness/progression-rules";
import { recordsBeaten, type ExerciseRecord } from "@/domain/fitness/progression";
import type { FitnessSessionTemplate, TemplateExercise } from "@/domain/fitness/session-template";
import {
  addSet,
  moveExercise,
  removeExercise,
  removeSet,
  restoreExercise,
  restoreSet,
  setExerciseNote,
  setExerciseSnapshot,
  setSetWarmup,
  toggleSetDone,
  typeInSet,
  type RemovedExercise,
  type RemovedSet,
} from "@/domain/fitness/workout-edits";
import {
  workSets,
  type FitnessWorkoutLog,
  type LoggedExercise,
  type RecoveryCheckIn,
} from "@/domain/fitness/workout-log";
import { workoutDurationMinutes, workoutSummary } from "@/domain/fitness/workout-summary";
import { formatCalendarDateFr } from "@/i18n/format";
import { t } from "@/i18n";
import { ActionsSheet, type SheetAction } from "./actions-sheet";
import { ExerciseCard } from "./exercise-card";
import { ExercisePicker } from "./exercise-picker";
import { FinishSummary } from "./finish-summary";
import { formatKg } from "./fitness-format";
import { recordSummaryLine } from "./record-format";
import { exerciseName, freeTargetsLine } from "./session-meta";
import {
  applyLabel,
  SuggestionCard,
  SuggestionChip,
  SuggestionSheet,
  suggestionNext,
  suggestionSentence,
  useSuggestionActions,
} from "./suggestion-card";
import { TargetSheet } from "./target-sheet";
import { useExerciseCatalogMap } from "./use-exercise-catalog";
import { useWorkout } from "./use-workout";
import { AddDayNote, DayNote, WorkoutTitle, type DayNoteProps } from "./workout-texts";

const TYPING_DEBOUNCE_MS = 300;

type Edit = (exercises: LoggedExercise[]) => LoggedExercise[];
type Mode = "live" | "read" | "edit";

function useMinutesSince(iso: string, live: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [live]);
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
}

/** One line per exercise that beat a record (« Développé couché · 84 kg, ton meilleur max estimé »). */
function recordLines(
  exercises: LoggedExercise[],
  beaten: Map<string, ExerciseRecord[]>,
  catalog: Map<string, ExerciseCatalogEntry>,
): string[] {
  const seen = new Set<string>();
  return exercises.flatMap((exercise) => {
    const records = beaten.get(exercise.exerciseId);
    if (records === undefined || seen.has(exercise.exerciseId)) return [];
    seen.add(exercise.exerciseId);
    const name = exerciseName(catalog, exercise.exerciseId, exercise.nameFrSnapshot);
    return [recordSummaryLine(records[0]!, name)];
  });
}

type History = { logs: FitnessWorkoutLog[]; templates: FitnessSessionTemplate[] };

/**
 * The workout page (019 ui-routes § Workout, FR-005, FR-006, FR-020 to FR-029). Its title, and the
 * day's notes once it is finished, are edited where they are read (028).
 */
export function WorkoutScreen({ workoutId }: { workoutId: string }) {
  return (
    <DirectEditScope key={workoutId} owner={{ kind: "workout", id: workoutId }}>
      <WorkoutPage id={workoutId} />
    </DirectEditScope>
  );
}

function WorkoutPage({ id }: { id: string }) {
  const { workout, refresh } = useWorkout(id);
  const { shown, removedHere, setRemovedHere } = useLastLive(workout);
  /** Its sets are being logged or corrected: it stays, even deleted on another device. */
  const [held, setHeld] = useState(false);
  const lastLive = useRef(shown);
  if (shown !== null) lastLive.current = shown;
  const [history, setHistory] = useState<History>();

  useEffect(() => {
    let left = false;
    void Promise.all([
      getFitnessWorkoutUseCases().then((useCases) => useCases.listWorkouts()),
      getFitnessSessionTemplateUseCases().then((useCases) => useCases.listTemplates()),
    ]).then(([logs, templates]) => {
      if (left) return;
      setHistory({ logs, templates: templates.filter((row) => row.deletedAt === null) });
    });
    return () => {
      left = true;
    };
  }, [id]);

  if (workout === undefined || history === undefined || removedHere) return null;
  const live = shown ?? (held ? lastLive.current : null);
  if (live === null) return <GoneWorkout id={id} exists={workout !== null} />;
  return (
    <WorkoutBody
      workout={live}
      refresh={refresh}
      logs={history.logs}
      templates={history.templates}
      onHeld={setHeld}
      onRemoved={setRemovedHere}
    />
  );
}

/** Deleted, or never there. */
function GoneWorkout({ id, exists }: { id: string; exists: boolean }) {
  return (
    <main className="mx-auto max-w-lg p-4" data-testid="fitness-workout-editor">
      <DetailBackLink href="/fitness" label={t("fitness.workout.back")} />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="fitness-workout-gone">
          {t(exists ? "edit.gone" : "fitness.sessions.notFound")}
        </p>
        {exists ? <GoneRestore owner={{ kind: "workout", id }} /> : null}
      </div>
    </main>
  );
}

type WorkoutBodyProps = {
  /** As stored now: a title or a note edited, « Annuler », a sync. */
  workout: FitnessWorkoutLog;
  refresh(): Promise<FitnessWorkoutLog | null>;
  logs: FitnessWorkoutLog[];
  templates: FitnessSessionTemplate[];
  onHeld(held: boolean): void;
  onRemoved(removed: boolean): void;
};

/**
 * Three ways of being on the page. `read`: what the device stores. `live` and `edit`: the sets on
 * screen are the truth, in a draft. The live ones are written at each change through one queue
 * (typing after a 300 ms pause, ✓ and the rest at once), so a write that resolves late never
 * overwrites newer typing; those being corrected are written by « OK ».
 */
function WorkoutBody({ workout, refresh, logs, templates, onHeld, onRemoved }: WorkoutBodyProps) {
  const { id } = workout;
  const router = useRouter();
  const catalog = useExerciseCatalogMap();
  const { showUndo } = useUndoDelete();
  const { openField } = useDirectEdit();
  const [mode, setMode] = useState<Mode>(workout.status === "in_progress" ? "live" : "read");
  const modeNow = useRef(mode);
  const enter = (next: Mode) => {
    modeNow.current = next;
    setMode(next);
  };
  const [draft] = useState(() =>
    createWorkoutDraft(mode === "live" ? workout.loggedExercises : null),
  );
  const [drafted, setDrafted] = useState(draft.exercises);
  const [day, setDay] = useState({ from: workout.calendarDate, to: workout.calendarDate });
  /** Something could not be written. « Réessayer » writes the sets again, unless told otherwise. */
  const [failed, setFailed] = useState<{ again?: () => void } | null>(null);
  const [finished, setFinished] = useState<FitnessWorkoutLog | null>(null);
  const [template, setTemplate] = useState<FitnessSessionTemplate | undefined>(() =>
    templates.find((row) => row.id === workout.sessionTemplateId),
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [setMenu, setSetMenu] = useState<{ exercise: number; set: number } | null>(null);
  const [exerciseMenu, setExerciseMenu] = useState<number | null>(null);
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [targetFor, setTargetFor] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<RowSuggestion[]>([]);
  const [openSuggestion, setOpenSuggestion] = useState<ProgressionSuggestion | null>(null);
  const [keepFree, setKeepFree] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const writer = useMemo(
    () =>
      createSerialWriter({
        onError: (error) => console.error("Sport: workout not saved", error),
      }),
    [],
  );
  const minutes = useMinutesSince(workout.startedAt, mode === "live");
  const templateId = workout.sessionTemplateId;

  // A note whose exercise is removed on another device stays on screen until it is left.
  const stored = useRef(workout.loggedExercises);
  const typedName = openField === null ? null : dayNoteName(openField);
  if (typedName === null || exerciseNames(workout.loggedExercises).includes(typedName)) {
    stored.current = workout.loggedExercises;
  }
  const exercises = drafted ?? stored.current;
  const names = exerciseNames(exercises);

  const holding = mode !== "read" || finished !== null;
  useLayoutEffect(() => onHeld(holding), [holding, onHeld]);

  // The notes aren't edited during « Modifier »: « Annuler » of one, or a sync, still shows.
  useEffect(() => {
    if (mode !== "edit") return;
    draft.followNotes(workout.loggedExercises);
    setDrafted(draft.exercises);
  }, [draft, mode, workout.loggedExercises]);

  const loadSuggestions = useCallback(async () => {
    if (templateId === null) return;
    const uc = await getFitnessProgressionUseCases();
    setSuggestions(await uc.suggestionsForTemplate(templateId));
  }, [templateId]);

  const startedLive = useRef(mode === "live");
  useEffect(() => {
    if (startedLive.current) void loadSuggestions();
  }, [loadSuggestions]);

  /** Every write of this page goes through the same queue, in order. False: not written. */
  const enqueue = useCallback(
    async <T,>(
      write: () => Promise<T>,
      options: { field?: string; again?: () => void } = {},
    ): Promise<{ value: T } | false> => {
      const { field, again } = options;
      const result = await writer.enqueue(id, write, { field });
      if (result.status === "failed") setFailed({ again });
      if (result.status !== "written") return false;
      // Another write that succeeds doesn't make up for sets that failed.
      if (modeNow.current !== "live" || !draft.unsaved) setFailed(null);
      return { value: result.value };
    },
    [draft, id, writer],
  );

  const writeExercises = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    return enqueue(
      async () => {
        const uc = await getFitnessWorkoutUseCases();
        return draft.save((exercises, from) => uc.updateLoggedExercises(id, exercises, { from }));
      },
      { field: "loggedExercises" },
    );
  }, [draft, enqueue, id]);

  // Leaving the page writes what is still waiting for its pause, or could not be written.
  useEffect(
    () => () => {
      if (modeNow.current === "live" && draft.unsaved) void writeExercises();
    },
    [draft, writeExercises],
  );

  /** The live sets, all on the device; false when they could not be written. */
  const writeAll = async (): Promise<boolean> => {
    if (draft.unsaved) await writeExercises();
    await writer.flush(id);
    return !draft.unsaved;
  };

  const apply = (edit: Edit, options: { typing?: boolean } = {}) => {
    if (modeNow.current === "read") {
      // « Annuler », pressed once « OK » or « Terminer » has closed the draft.
      const undo = () =>
        void enqueue(
          async () => (await getFitnessWorkoutUseCases()).editLoggedExercises(id, edit),
          { again: undo },
        );
      undo();
      return;
    }
    if (!draft.edit(edit)) return;
    setDrafted(draft.exercises);
    if (modeNow.current !== "live") return;
    clearTimeout(timer.current);
    if (options.typing === true) {
      timer.current = setTimeout(() => void writeExercises(), TYPING_DEBOUNCE_MS);
    } else {
      void writeExercises();
    }
  };

  const commitNow = () => {
    if (timer.current !== undefined) void writeExercises();
  };

  const lasts = useMemo(
    () =>
      exercises.map((exercise) =>
        lastPerformance({
          logs,
          exerciseId: exercise.exerciseId,
          templateExerciseKey: exercise.templateExerciseKey,
          sessionTemplateId: workout.sessionTemplateId,
          excludeWorkoutId: id,
        }),
      ),
    [exercises, logs, workout.sessionTemplateId, id],
  );
  const beaten = useMemo(
    () =>
      recordsBeaten({ ...workout, loggedExercises: exercises }, logs, (exerciseId) => {
        const entry = catalog.get(exerciseId);
        return { loadType: loadTypeOf(entry), measure: measureOf(entry) };
      }),
    [workout, exercises, logs, catalog],
  );
  const templateRowOf = (exercise: LoggedExercise): TemplateExercise | undefined =>
    exercise.templateExerciseKey == null
      ? undefined
      : template?.templateExercises.find((row) => row.key === exercise.templateExerciseKey);

  const deleteSet = (at: { exercise: number; set: number }) => {
    const removal = draft.removal();
    const name = names[at.exercise];
    let removed = null as RemovedSet | null;
    apply((current) => {
      const result = removeSet(current, at);
      removed = result.removed;
      return result.exercises;
    });
    const restored = removed;
    if (restored === null) return;
    showUndo({
      message: t("fitness.workout.setDeleted"),
      actionLabel: t("action.undo"),
      onUndo: () => {
        if (!removal.stands()) return;
        apply((current) => {
          // By name: its exercise may have been moved since.
          const exerciseIndex = exerciseNames(current).indexOf(name ?? "");
          return exerciseIndex === -1
            ? current
            : restoreSet(current, { ...restored, exerciseIndex });
        });
      },
    });
  };

  const removeExerciseAt = (index: number) => {
    const removal = draft.removal();
    let removed = null as RemovedExercise | null;
    apply((current) => {
      const result = removeExercise(current, index);
      removed = result.removed;
      return result.exercises;
    });
    const restored = removed;
    if (restored === null) return;
    showUndo({
      message: t("fitness.workout.exerciseRemoved"),
      actionLabel: t("action.undo"),
      onUndo: () => {
        if (removal.stands()) apply((current) => restoreExercise(current, restored));
      },
    });
  };

  const deleteWorkout = async () => {
    await getOpenField()?.leave();
    commitNow();
    const deleted = await enqueue(
      async () => (await getFitnessWorkoutUseCases()).deleteWorkout(id),
      { again: () => void deleteWorkout() },
    );
    if (deleted === false) return;
    onRemoved(true);
    router.push("/fitness");
    showUndo({
      message: t("fitness.workout.deleted"),
      actionLabel: t("action.undo"),
      onUndo: async () => {
        const uc = await getFitnessWorkoutUseCases();
        await uc.restoreWorkout(id);
        router.push(`/fitness/workout/${id}`);
      },
    });
  };

  const saveAsSession = async () => {
    // The séance takes the title as typed.
    await getOpenField()?.leave();
    const created = await enqueue(
      async () => (await getFitnessWorkoutUseCases()).saveWorkoutAsTemplate(id),
      { again: () => void saveAsSession() },
    );
    if (created === false) return;
    showUndo({
      message: t("fitness.history.savedAsSession"),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        const uc = await getFitnessSessionTemplateUseCases();
        await uc.deleteTemplate(created.value.id);
      },
    });
  };

  const complete = async () => {
    await getOpenField()?.leave();
    // Never finished without its last sets: the line above says they could not be written.
    if (!(await writeAll())) return;
    const done = await enqueue(
      async () => (await getFitnessWorkoutUseCases()).completeWorkout(id),
      { again: () => void complete() },
    );
    if (done === false) return;
    await Promise.all([refresh(), loadSuggestions().catch(() => undefined)]);
    draft.close();
    enter("read");
    setDrafted(null);
    setFinished(done.value);
    window.scrollTo({ top: 0 });
  };

  const saveRecovery = (recovery: RecoveryCheckIn | null) =>
    void enqueue(async () => (await getFitnessWorkoutUseCases()).updateRecovery(id, recovery), {
      field: "recovery",
      again: () => saveRecovery(recovery),
    });

  const startEdit = async () => {
    // One way of editing at a time: the open note is saved first, and stays open if it can't be.
    const left = await getOpenField()?.leave();
    if (left?.kind === "kept") return;
    const row = await refresh();
    if (row === null || row.deletedAt !== null || modeNow.current !== "read") return;
    draft.open(row.loggedExercises);
    setDrafted(draft.exercises);
    setDay({ from: row.calendarDate, to: row.calendarDate });
    enter("edit");
  };

  const endEdit = (options?: { givenUp: boolean }) => {
    draft.close(options);
    enter("read");
    setDrafted(null);
    setFailed(null);
  };

  const finishEdit = async () => {
    const calendarDate = day.to === day.from ? undefined : day.to;
    const saved = await enqueue(async () => {
      const uc = await getFitnessWorkoutUseCases();
      return draft.save((exercises, from) =>
        uc.correctWorkout(id, { exercises, from, calendarDate }),
      );
    });
    // What was corrected stays on screen until it is on the device.
    if (saved === false) return;
    await refresh();
    endEdit();
  };

  /** The séance row's target and note, as on the séance page; the target is also today's snapshot. */
  const saveTarget = async (index: number, target: ExerciseTarget, note: string) => {
    const exercise = exercises[index];
    const row = exercise === undefined ? undefined : templateRowOf(exercise);
    if (template === undefined || row === undefined) return;
    const ref = row.key ?? template.templateExercises.indexOf(row);
    const uc = await getFitnessSessionTemplateUseCases();
    const result = await uc.setExerciseTarget(template.id, ref, target);
    if (!result.ok) return;
    setTemplate(result.template);
    apply((current) => setExerciseSnapshot(current, index, target));
    if (note !== (row.notes ?? "").trim()) {
      setTemplate(await uc.setExerciseNotes(template.id, ref, note));
    }
  };

  const snapshotFor = (suggestion: ProgressionSuggestion) =>
    (draft.exercises ?? exercises).findIndex(
      (exercise) =>
        exercise.templateExerciseKey === suggestion.templateExerciseKey &&
        exercise.exerciseId === suggestion.to.exerciseId,
    );
  const tryAgain = () => {
    if (failed?.again !== undefined) failed.again();
    else void (mode === "edit" ? finishEdit() : writeExercises());
  };

  const suggestionActions = useSuggestionActions({
    onChange: () => void loadSuggestions(),
    onApplied:
      mode === "live"
        ? (suggestion) => {
            const index = snapshotFor(suggestion);
            const target = { ...suggestion.to } as ExerciseTarget & { exerciseId?: string };
            delete target.exerciseId;
            if (index >= 0) apply((current) => setExerciseSnapshot(current, index, target));
          }
        : undefined,
    onUndone:
      mode === "live"
        ? (suggestion) => {
            const index = snapshotFor(suggestion);
            const from = { ...suggestion.from } as ExerciseTarget & { exerciseId?: string };
            delete from.exerciseId;
            if (index >= 0) apply((current) => setExerciseSnapshot(current, index, from));
          }
        : undefined,
  });
  const inlineSuggestion = (exercise: LoggedExercise) =>
    suggestions.find(
      (found) => found.suggestion.templateExerciseKey === exercise.templateExerciseKey,
    )?.suggestion;

  const editable = mode !== "read";
  const summary = workoutSummary({ ...workout, loggedExercises: exercises });

  if (finished !== null) {
    return (
      <main className="mx-auto max-w-lg p-4">
        <FinishSummary
          workout={finished}
          durationMinutes={workoutDurationMinutes(finished)}
          workSetCount={summary.workSetCount}
          records={recordLines(exercises, beaten, catalog)}
          suggestions={
            templateId !== null ? (
              suggestions.length > 0 ? (
                <section data-testid="fitness-finish-suggestions">
                  <h2 className="mb-2">{t("fitness.summary.next")}</h2>
                  <ul className="flex flex-col gap-2">
                    {suggestions.map(({ suggestion, exerciseId }) => (
                      <SuggestionCard
                        key={suggestion.key}
                        title={exerciseName(catalog, exerciseId)}
                        sentence={suggestionSentence(suggestion, catalog)}
                        applyText={applyLabel(suggestion)}
                        testId={`fitness-suggestion-${suggestion.templateExerciseKey}`}
                        onApply={() => void suggestionActions.apply(templateId, suggestion)}
                        onLater={() => void suggestionActions.later(templateId, suggestion)}
                      />
                    ))}
                  </ul>
                </section>
              ) : null
            ) : keepFree && freeTargetsLine(finished, catalog) !== "" ? (
              <section data-testid="fitness-finish-suggestions">
                <h2 className="mb-2">{t("fitness.summary.next")}</h2>
                <ul>
                  <SuggestionCard
                    title={finished.title}
                    sentence={t("fitness.suggest.setTarget", {
                      summary: freeTargetsLine(finished, catalog),
                    })}
                    applyText={t("fitness.suggest.apply")}
                    testId="fitness-suggestion-free"
                    onApply={() => {
                      setKeepFree(false);
                      void saveAsSession();
                    }}
                    onLater={() => setKeepFree(false)}
                  />
                </ul>
              </section>
            ) : null
          }
          onRecovery={saveRecovery}
        />
      </main>
    );
  }

  const meta =
    mode === "live"
      ? t("fitness.workout.elapsed", { minutes })
      : summary.durationMinutes === null
        ? formatCalendarDateFr(workout.calendarDate, localCalendarDate())
        : t("fitness.workout.finishedMeta", {
            date: formatCalendarDateFr(workout.calendarDate, localCalendarDate()),
            duration: t("fitness.unit.minutes", { value: summary.durationMinutes }),
          });

  const menuActions: SheetAction[] = [
    ...(mode === "read"
      ? [
          {
            label: t("fitness.workout.edit"),
            icon: <NotebookPen className="size-5" strokeWidth={1.75} />,
            testId: "fitness-workout-action-edit",
            onSelect: () => void startEdit(),
          },
          {
            label: t("fitness.workout.saveAsSession"),
            icon: <BookmarkPlus className="size-5" strokeWidth={1.75} />,
            testId: "fitness-workout-action-save",
            onSelect: () => void saveAsSession(),
          },
        ]
      : []),
    {
      label: t("fitness.workout.deleteSession"),
      icon: <Trash2 className="size-5" strokeWidth={1.75} />,
      testId: "fitness-workout-action-delete",
      quiet: true,
      onSelect: () => void deleteWorkout(),
    },
  ];

  const menuSet = setMenu === null ? undefined : exercises[setMenu.exercise]?.sets[setMenu.set];
  const setActions: SheetAction[] =
    setMenu === null || menuSet === undefined
      ? []
      : [
          {
            label:
              menuSet.warmup === true ? t("fitness.workout.workSet") : t("fitness.workout.warmup"),
            icon: <Flame className="size-5" strokeWidth={1.75} />,
            testId: "fitness-set-action-warmup",
            onSelect: () =>
              apply((current) => setSetWarmup(current, setMenu, menuSet.warmup !== true)),
          },
          {
            label: t("fitness.workout.removeSet"),
            icon: <Trash2 className="size-5" strokeWidth={1.75} />,
            testId: "fitness-set-action-delete",
            quiet: true,
            onSelect: () => deleteSet(setMenu),
          },
        ];

  const menuExercise = exerciseMenu === null ? undefined : exercises[exerciseMenu];
  const exerciseActions: SheetAction[] =
    exerciseMenu === null || menuExercise === undefined
      ? []
      : [
          ...(templateRowOf(menuExercise) !== undefined
            ? [
                {
                  label: t("fitness.workout.editTarget"),
                  icon: <Target className="size-5" strokeWidth={1.75} />,
                  testId: "fitness-exercise-action-target",
                  onSelect: () => setTargetFor(exerciseMenu),
                },
              ]
            : []),
          ...(exerciseMenu > 0
            ? [
                {
                  label: t("fitness.workout.moveUp"),
                  icon: <ArrowUp className="size-5" strokeWidth={1.75} />,
                  testId: "fitness-exercise-action-up",
                  onSelect: () => apply((current) => moveExercise(current, exerciseMenu, -1)),
                },
              ]
            : []),
          ...(exerciseMenu < exercises.length - 1
            ? [
                {
                  label: t("fitness.workout.moveDown"),
                  icon: <ArrowDown className="size-5" strokeWidth={1.75} />,
                  testId: "fitness-exercise-action-down",
                  onSelect: () => apply((current) => moveExercise(current, exerciseMenu, 1)),
                },
              ]
            : []),
          {
            label: t("fitness.workout.dayNote"),
            icon: <NotebookPen className="size-5" strokeWidth={1.75} />,
            testId: "fitness-exercise-action-note",
            onSelect: () => setNoteFor(exerciseMenu),
          },
          {
            label: t("fitness.workout.removeExercise"),
            icon: <X className="size-5" strokeWidth={1.75} />,
            testId: "fitness-exercise-action-remove",
            quiet: true,
            onSelect: () => removeExerciseAt(exerciseMenu),
          },
        ];

  const noteProps = (exercise: LoggedExercise, name: string): DayNoteProps => ({
    workoutId: id,
    field: dayNoteField(name),
    exercise: exerciseName(catalog, exercise.exerciseId, exercise.nameFrSnapshot),
    note: exercise.note,
  });

  const targetExercise = targetFor === null ? undefined : exercises[targetFor];
  const targetRow = targetExercise === undefined ? undefined : templateRowOf(targetExercise);

  return (
    <main
      className="mx-auto max-w-lg p-4"
      data-testid="fitness-workout-editor"
      data-mode={mode}
      data-status={workout.status}
    >
      <div className="flex items-center justify-between gap-2">
        <DetailBackLink href="/fitness" label={t("fitness.workout.back")} />
        {mode !== "edit" ? (
          <IconButton
            label={t("fitness.workout.menu")}
            icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
            data-testid="fitness-workout-menu"
            onClick={() => setMenuOpen(true)}
          />
        ) : null}
      </div>

      <header className="mt-1">
        {mode === "edit" ? (
          <h1
            className="text-2xl leading-[1.1] tracking-[-0.01em] wrap-anywhere"
            data-testid="fitness-workout-title"
          >
            {workout.title}
          </h1>
        ) : (
          <WorkoutTitle workout={workout} live={mode === "live"} />
        )}
        {mode === "edit" ? (
          <WorkoutDay day={day.to} onChange={(to) => setDay({ ...day, to })} />
        ) : (
          <p
            className="mt-1 text-sm text-sourdine"
            data-testid={mode === "live" ? "fitness-workout-elapsed" : "fitness-workout-finished"}
          >
            {meta}
          </p>
        )}
      </header>

      {/* Not between two sets: it would move them. */}
      {mode === "read" ? (
        <div className="mt-2">
          <EditHint />
        </div>
      ) : null}

      {failed !== null ? (
        <p
          role="status"
          className="mt-3 flex items-center justify-between gap-2 rounded-control bg-aube-pale px-3 py-2 text-sm text-encre"
          data-testid="fitness-workout-save-failed"
        >
          {t("fitness.workout.saveFailed")}
          <Button variant="quiet" size="sm" onClick={tryAgain}>
            {t("fitness.action.retry")}
          </Button>
        </p>
      ) : null}

      <div className="mt-4 flex flex-col gap-3">
        {exercises.map((exercise, index) => (
          <ExerciseCard
            key={names[index]}
            exercise={exercise}
            testSuffix={String(index)}
            entry={catalog.get(exercise.exerciseId)}
            name={exerciseName(catalog, exercise.exerciseId, exercise.nameFrSnapshot)}
            last={lasts[index] ?? null}
            personalRecord={beaten.has(exercise.exerciseId)}
            templateNote={templateRowOf(exercise)?.notes}
            dayNote={
              mode === "read" ? <DayNote {...noteProps(exercise, names[index]!)} /> : undefined
            }
            corner={
              mode === "read" ? <AddDayNote {...noteProps(exercise, names[index]!)} /> : undefined
            }
            editable={editable}
            suggestion={(() => {
              const found = mode === "live" ? inlineSuggestion(exercise) : undefined;
              if (found === undefined) return undefined;
              return (
                <SuggestionChip
                  label={t("fitness.suggest.inline", {
                    next: suggestionNext(found, catalog),
                  })}
                  testId="fitness-inline-suggestion"
                  onOpen={() => setOpenSuggestion(found)}
                />
              );
            })()}
            onSetChange={(setIndex, next, field, placeholder) =>
              apply(
                (current) =>
                  typeInSet(current, { exercise: index, set: setIndex }, next, field, placeholder),
                { typing: true },
              )
            }
            onCommit={commitNow}
            onToggleDone={(setIndex, placeholder) =>
              apply((current) =>
                toggleSetDone(current, { exercise: index, set: setIndex }, placeholder),
              )
            }
            onAddSet={() => apply((current) => addSet(current, index))}
            onSetMenu={(setIndex) => setSetMenu({ exercise: index, set: setIndex })}
            onDeleteSet={(setIndex) => deleteSet({ exercise: index, set: setIndex })}
            onMenu={() => setExerciseMenu(index)}
          />
        ))}
      </div>

      {editable ? (
        <Button
          variant="quiet"
          className="mt-2 -ml-2 max-w-full text-left whitespace-normal"
          data-testid="fitness-workout-add-exercise"
          onClick={() => setPickerOpen(true)}
        >
          <Plus className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
          {t("fitness.workout.addExercise")}
        </Button>
      ) : null}

      <div className="mt-6 flex flex-col gap-2">
        {mode === "live" ? (
          <Button
            fullWidth
            size="lg"
            data-testid="fitness-workout-complete"
            onClick={() => void complete()}
          >
            {t("fitness.workout.finish")}
          </Button>
        ) : mode === "read" ? (
          <Button
            variant="secondary"
            fullWidth
            data-testid="fitness-workout-edit"
            onClick={() => void startEdit()}
          >
            {t("fitness.workout.edit")}
          </Button>
        ) : (
          <>
            <Button
              fullWidth
              size="lg"
              data-testid="fitness-workout-edit-done"
              onClick={() => void finishEdit()}
            >
              {t("fitness.workout.editDone")}
            </Button>
            <Button
              variant="quiet"
              fullWidth
              data-testid="fitness-workout-edit-cancel"
              onClick={() => endEdit({ givenUp: true })}
            >
              {t("fitness.workout.editCancel")}
            </Button>
          </>
        )}
      </div>

      {/* 015 T1526: souvenirs linked to this workout, « Relier à… » and « Créer un souvenir ». */}
      {mode === "read" ? (
        <div className="mt-6">
          <LinkedSection target={{ kind: "fitness_workout", id }} />
        </div>
      ) : null}

      <ActionsSheet
        open={menuOpen}
        title={workout.title}
        onClose={() => setMenuOpen(false)}
        testId="fitness-workout-actions"
        actions={menuActions}
      />
      <ActionsSheet
        open={setMenu !== null}
        title={setMenu === null ? "" : t("fitness.workout.setMenu", { n: String(setMenu.set + 1) })}
        onClose={() => setSetMenu(null)}
        testId="fitness-set-actions"
        actions={setActions}
      />
      <ActionsSheet
        open={exerciseMenu !== null}
        title={
          menuExercise === undefined
            ? ""
            : exerciseName(catalog, menuExercise.exerciseId, menuExercise.nameFrSnapshot)
        }
        onClose={() => setExerciseMenu(null)}
        testId="fitness-exercise-actions"
        actions={exerciseActions}
      />
      <DayNoteSheet
        open={noteFor !== null}
        note={noteFor === null ? "" : (exercises[noteFor]?.note ?? "")}
        onClose={() => setNoteFor(null)}
        onSave={(note) => {
          if (noteFor !== null) apply((current) => setExerciseNote(current, noteFor, note));
        }}
      />
      <TargetSheet
        open={targetRow !== undefined}
        title={
          targetExercise === undefined
            ? ""
            : exerciseName(catalog, targetExercise.exerciseId, targetExercise.nameFrSnapshot)
        }
        entry={targetExercise === undefined ? undefined : catalog.get(targetExercise.exerciseId)}
        target={targetRow === undefined ? {} : targetOfRow(targetRow)}
        note={targetRow?.notes ?? ""}
        onSave={(target, note) => {
          if (targetFor !== null) void saveTarget(targetFor, target, note);
        }}
        onClose={() => setTargetFor(null)}
      />
      <SuggestionSheet
        open={openSuggestion !== null}
        title={openSuggestion === null ? "" : exerciseName(catalog, openSuggestion.from.exerciseId)}
        sentence={openSuggestion === null ? "" : suggestionSentence(openSuggestion, catalog)}
        applyText={openSuggestion === null ? "" : applyLabel(openSuggestion)}
        onApply={() => {
          if (openSuggestion !== null && templateId !== null) {
            void suggestionActions.apply(templateId, openSuggestion);
          }
        }}
        onLater={() => {
          if (openSuggestion !== null && templateId !== null) {
            void suggestionActions.later(templateId, openSuggestion);
          }
        }}
        onClose={() => setOpenSuggestion(null)}
      />
      <ExercisePicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(entry) => {
          rememberExerciseId(entry.id);
          apply((current) => [
            ...current,
            { exerciseId: entry.id, nameFrSnapshot: entry.nameFr, sets: [{}] },
          ]);
        }}
      />
    </main>
  );
}

function WorkoutDay({ day, onChange }: { day: string; onChange(day: string): void }) {
  const id = useId();
  return (
    <div className="mt-2 flex flex-col gap-1">
      <label htmlFor={`${id}-date`} className="text-sm text-sourdine">
        {t("fitness.workout.dateLabel")}
      </label>
      <input
        id={`${id}-date`}
        type="date"
        value={day}
        max={localCalendarDate()}
        data-testid="fitness-workout-edit-date"
        onChange={(event) => {
          if (event.target.value !== "") onChange(event.target.value);
        }}
        className="min-h-11 w-full min-w-0 overflow-hidden rounded-control border border-trait bg-carte px-3 text-base text-encre"
      />
    </div>
  );
}

function DayNoteSheet({
  open,
  note,
  onClose,
  onSave,
}: {
  open: boolean;
  note: string;
  onClose: () => void;
  onSave: (note: string) => void;
}) {
  if (!open) return null;
  return <DayNoteSheetBody note={note} onClose={onClose} onSave={onSave} />;
}

function DayNoteSheetBody({
  note,
  onClose,
  onSave,
}: {
  note: string;
  onClose: () => void;
  onSave: (note: string) => void;
}) {
  const id = useId();
  const [value, setValue] = useState(note);
  const close = () => {
    if (value.trim() !== note.trim()) onSave(value);
    onClose();
  };
  return (
    <Sheet
      open
      onClose={close}
      title={t("fitness.workout.dayNote")}
      testId="fitness-day-note-sheet"
      footer={
        <Button fullWidth data-testid="fitness-day-note-done" onClick={close}>
          {t("fitness.workout.editDone")}
        </Button>
      }
    >
      <label htmlFor={id} className="sr-only">
        {t("fitness.workout.dayNote")}
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={500}
        value={value}
        placeholder={t("fitness.workout.dayNotePlaceholder")}
        data-testid="fitness-day-note"
        onChange={(event) => setValue(event.target.value)}
        className="mb-2 w-full rounded-control border border-trait bg-carte px-3 py-2 text-base text-encre placeholder:text-sourdine"
      />
    </Sheet>
  );
}
