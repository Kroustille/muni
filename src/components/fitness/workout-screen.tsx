"use client";

import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Ellipsis,
  Flame,
  NotebookPen,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { DetailBackLink } from "@/components/DetailBackLink";
import { LinkedSection } from "@/components/links/linked-section";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import {
  getFitnessProgressionUseCases,
  getFitnessSessionTemplateUseCases,
  getFitnessWorkoutUseCases,
} from "@/composition/client";
import type { RowSuggestion } from "@/application/fitness/progression";
import { rememberExerciseId } from "@/application/fitness/recent-exercises";
import { createSerialWriter } from "@/application/fitness/serial-writer";
import { isValidTemplateTitle } from "@/application/fitness/session-template";
import { localCalendarDate } from "@/application/fitness/today";
import { loadTypeOf, measureOf, type ExerciseCatalogEntry } from "@/domain/fitness/catalog";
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

/**
 * The workout page (019 ui-routes § Workout, FR-005, FR-006, FR-020 to FR-029). The sets on
 * screen are the truth while it is open: each change shows at once and is written through one
 * serialized queue for this workout (typing after a 300 ms pause, ✓ and the rest at once), so a
 * write that resolves late never overwrites newer typing.
 */
export function WorkoutScreen({ workoutId }: { workoutId: string }) {
  const [loaded, setLoaded] = useState<
    | {
        workout: FitnessWorkoutLog | null;
        logs: FitnessWorkoutLog[];
        templates: FitnessSessionTemplate[];
      }
    | undefined
  >();

  const load = useCallback(async () => {
    const [workouts, templates] = await Promise.all([
      getFitnessWorkoutUseCases(),
      getFitnessSessionTemplateUseCases(),
    ]);
    const [workout, logs, all] = await Promise.all([
      workouts.getWorkout(workoutId),
      workouts.listWorkouts(),
      templates.listTemplates(),
    ]);
    setLoaded({
      workout: workout === undefined || workout.deletedAt !== null ? null : workout,
      logs,
      templates: all.filter((template) => template.deletedAt === null),
    });
  }, [workoutId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loaded === undefined) return null;
  if (loaded.workout === null) {
    return (
      <div className="mx-auto max-w-lg p-4" data-testid="fitness-workout-editor">
        <DetailBackLink href="/fitness" label={t("fitness.workout.back")} />
        <p className="mt-4 text-sourdine">{t("fitness.sessions.notFound")}</p>
      </div>
    );
  }
  return (
    <WorkoutBody
      key={loaded.workout.id}
      initial={loaded.workout}
      logs={loaded.logs}
      templates={loaded.templates}
    />
  );
}

function WorkoutBody({
  initial,
  logs,
  templates,
}: {
  initial: FitnessWorkoutLog;
  logs: FitnessWorkoutLog[];
  templates: FitnessSessionTemplate[];
}) {
  const id = initial.id;
  const router = useRouter();
  const catalog = useExerciseCatalogMap();
  const { showUndo } = useUndoDelete();
  const [stored, setStored] = useState(initial);
  const [exercises, setExercises] = useState(initial.loggedExercises);
  const latest = useRef(initial.loggedExercises);
  const [mode, setMode] = useState<Mode>(initial.status === "in_progress" ? "live" : "read");
  const [editStart, setEditStart] = useState<LoggedExercise[] | null>(null);
  const [details, setDetails] = useState({
    title: initial.title,
    calendarDate: initial.calendarDate,
  });
  const [saveFailed, setSaveFailed] = useState(false);
  const [finished, setFinished] = useState<FitnessWorkoutLog | null>(null);
  const [template, setTemplate] = useState<FitnessSessionTemplate | undefined>(() =>
    templates.find((row) => row.id === initial.sessionTemplateId),
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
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
  const minutes = useMinutesSince(stored.startedAt, mode === "live");
  const templateId = stored.sessionTemplateId;

  const loadSuggestions = useCallback(async () => {
    if (templateId === null) return;
    const uc = await getFitnessProgressionUseCases();
    setSuggestions(await uc.suggestionsForTemplate(templateId));
  }, [templateId]);

  useEffect(() => {
    if (initial.status === "in_progress") void loadSuggestions();
  }, [initial.status, loadSuggestions]);

  /** Every write of this workout goes through the same queue, in order. */
  const enqueue = useCallback(
    async <T,>(write: () => Promise<T>, field?: string): Promise<T | undefined> => {
      const result = await writer.enqueue(id, write, { field });
      if (result.status === "failed") setSaveFailed(true);
      if (result.status === "written") {
        setSaveFailed(false);
        return result.value;
      }
      return undefined;
    },
    [id, writer],
  );

  const writeExercises = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    return enqueue(async () => {
      const uc = await getFitnessWorkoutUseCases();
      return uc.updateLoggedExercises(id, latest.current);
    }, "loggedExercises");
  }, [enqueue, id]);

  // Leaving the page writes what is still waiting for its pause.
  useEffect(
    () => () => {
      if (timer.current !== undefined) void writeExercises();
    },
    [writeExercises],
  );

  const apply = (edit: Edit, options: { typing?: boolean } = {}) => {
    const next = edit(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setExercises(next);
    if (mode !== "live") return;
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
          sessionTemplateId: stored.sessionTemplateId,
          excludeWorkoutId: id,
        }),
      ),
    [exercises, logs, stored.sessionTemplateId, id],
  );
  const beaten = useMemo(
    () =>
      recordsBeaten({ ...stored, loggedExercises: exercises }, logs, (exerciseId) => {
        const entry = catalog.get(exerciseId);
        return { loadType: loadTypeOf(entry), measure: measureOf(entry) };
      }),
    [stored, exercises, logs, catalog],
  );
  const templateRowOf = (exercise: LoggedExercise): TemplateExercise | undefined =>
    exercise.templateExerciseKey == null
      ? undefined
      : template?.templateExercises.find((row) => row.key === exercise.templateExerciseKey);

  const deleteSet = (at: { exercise: number; set: number }) => {
    let removed: ReturnType<typeof removeSet>["removed"] = null;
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
      onUndo: () => apply((current) => restoreSet(current, restored)),
    });
  };

  const removeExerciseAt = (index: number) => {
    let removed: ReturnType<typeof removeExercise>["removed"] = null;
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
      onUndo: () => apply((current) => restoreExercise(current, restored)),
    });
  };

  const deleteWorkout = async () => {
    commitNow();
    await enqueue(async () => {
      const uc = await getFitnessWorkoutUseCases();
      await uc.deleteWorkout(id);
    });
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

  const saveDetails = async (patch: { title?: string; calendarDate?: string }) => {
    const saved = await enqueue(async () => {
      const uc = await getFitnessWorkoutUseCases();
      return uc.updateWorkoutDetails(id, patch);
    }, "details");
    if (saved !== undefined) {
      setStored((current) => ({
        ...current,
        title: saved.title,
        calendarDate: saved.calendarDate,
      }));
    }
  };

  const saveAsSession = async () => {
    commitNow();
    const created = await enqueue(async () => {
      const uc = await getFitnessWorkoutUseCases();
      return uc.saveWorkoutAsTemplate(id);
    });
    if (created === undefined) return;
    showUndo({
      message: t("fitness.history.savedAsSession"),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        const uc = await getFitnessSessionTemplateUseCases();
        await uc.deleteTemplate(created.id);
      },
    });
  };

  const complete = async () => {
    commitNow();
    const done = await enqueue(async () => {
      const uc = await getFitnessWorkoutUseCases();
      return uc.completeWorkout(id);
    });
    if (done === undefined) return;
    setStored(done);
    setMode("read");
    await loadSuggestions();
    setFinished(done);
    window.scrollTo({ top: 0 });
  };

  const saveRecovery = (recovery: RecoveryCheckIn | null) =>
    void enqueue(async () => {
      const uc = await getFitnessWorkoutUseCases();
      return uc.updateRecovery(id, recovery);
    }, "recovery");

  const startEdit = () => {
    setEditStart(latest.current);
    setDetails({ title: stored.title, calendarDate: stored.calendarDate });
    setMode("edit");
  };

  const cancelEdit = () => {
    if (editStart !== null) {
      latest.current = editStart;
      setExercises(editStart);
    }
    setEditStart(null);
    setMode("read");
  };

  const finishEdit = async () => {
    await writeExercises();
    const patch: { title?: string; calendarDate?: string } = {};
    if (details.title.trim() !== stored.title) patch.title = details.title.trim();
    if (details.calendarDate !== stored.calendarDate) patch.calendarDate = details.calendarDate;
    if (Object.keys(patch).length > 0) await saveDetails(patch);
    setEditStart(null);
    setMode("read");
  };

  /** The séance row's target and note, as on the séance page; the target is also today's snapshot. */
  const saveTarget = async (index: number, target: ExerciseTarget, note: string) => {
    const exercise = latest.current[index];
    const row = exercise === undefined ? undefined : templateRowOf(exercise);
    if (template === undefined || row === undefined) return;
    const rowIndex = template.templateExercises.indexOf(row);
    const uc = await getFitnessSessionTemplateUseCases();
    const result = await uc.setExerciseTarget(template.id, rowIndex, target);
    if (!result.ok) return;
    setTemplate(result.template);
    apply((current) => setExerciseSnapshot(current, index, target));
    if (note !== (row.notes ?? "").trim()) {
      setTemplate(await uc.setExerciseNotes(template.id, rowIndex, note));
    }
  };

  const snapshotFor = (suggestion: ProgressionSuggestion) =>
    latest.current.findIndex(
      (exercise) =>
        exercise.templateExerciseKey === suggestion.templateExerciseKey &&
        exercise.exerciseId === suggestion.to.exerciseId,
    );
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
  const summary = workoutSummary({ ...stored, loggedExercises: exercises });

  if (finished !== null) {
    return (
      <div className="mx-auto max-w-lg p-4">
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
      </div>
    );
  }

  const meta =
    mode === "live"
      ? t("fitness.workout.elapsed", { minutes })
      : summary.durationMinutes === null
        ? formatCalendarDateFr(stored.calendarDate, localCalendarDate())
        : t("fitness.workout.finishedMeta", {
            date: formatCalendarDateFr(stored.calendarDate, localCalendarDate()),
            duration: t("fitness.unit.minutes", { value: summary.durationMinutes }),
          });

  const menuActions: SheetAction[] = [
    {
      label: t("fitness.workout.rename"),
      icon: <Pencil className="size-5" strokeWidth={1.75} />,
      testId: "fitness-workout-action-rename",
      onSelect: () => setRenameOpen(true),
    },
    ...(mode === "read"
      ? [
          {
            label: t("fitness.workout.edit"),
            icon: <NotebookPen className="size-5" strokeWidth={1.75} />,
            testId: "fitness-workout-action-edit",
            onSelect: startEdit,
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

  const targetExercise = targetFor === null ? undefined : exercises[targetFor];
  const targetRow = targetExercise === undefined ? undefined : templateRowOf(targetExercise);

  return (
    <div
      className="mx-auto max-w-lg p-4"
      data-testid="fitness-workout-editor"
      data-mode={mode}
      data-status={stored.status}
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

      {mode === "edit" ? (
        <WorkoutDetailsForm details={details} onChange={setDetails} />
      ) : (
        <header className="mt-1">
          <h1 data-testid="fitness-workout-title">{stored.title}</h1>
          <p
            className="mt-1 text-sm text-sourdine"
            data-testid={mode === "live" ? "fitness-workout-elapsed" : "fitness-workout-finished"}
          >
            {meta}
          </p>
        </header>
      )}

      {saveFailed ? (
        <p
          role="status"
          className="mt-3 flex items-center justify-between gap-2 rounded-control bg-aube-pale px-3 py-2 text-sm text-encre"
          data-testid="fitness-workout-save-failed"
        >
          {t("fitness.workout.saveFailed")}
          <Button variant="quiet" size="sm" onClick={() => void writeExercises()}>
            {t("fitness.action.retry")}
          </Button>
        </p>
      ) : null}

      <div className="mt-4 flex flex-col gap-3">
        {exercises.map((exercise, index) => (
          <ExerciseCard
            key={`${exercise.templateExerciseKey ?? exercise.exerciseId}-${index}`}
            exercise={exercise}
            testSuffix={String(index)}
            entry={catalog.get(exercise.exerciseId)}
            name={exerciseName(catalog, exercise.exerciseId, exercise.nameFrSnapshot)}
            last={lasts[index] ?? null}
            personalRecord={beaten.has(exercise.exerciseId)}
            templateNote={templateRowOf(exercise)?.notes}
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
          className="mt-2 -ml-2"
          data-testid="fitness-workout-add-exercise"
          onClick={() => setPickerOpen(true)}
        >
          <Plus className="size-5" strokeWidth={1.75} aria-hidden />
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
            onClick={startEdit}
          >
            {t("fitness.workout.edit")}
          </Button>
        ) : (
          <>
            <Button
              fullWidth
              size="lg"
              disabled={!isValidTemplateTitle(details.title)}
              data-testid="fitness-workout-edit-done"
              onClick={() => void finishEdit()}
            >
              {t("fitness.workout.editDone")}
            </Button>
            <Button
              variant="quiet"
              fullWidth
              data-testid="fitness-workout-edit-cancel"
              onClick={cancelEdit}
            >
              {t("fitness.workout.editCancel")}
            </Button>
          </>
        )}
      </div>

      {/* 015 T1526: souvenirs linked to this workout, « Relier à… » and « Créer un souvenir ». */}
      {mode === "read" ? (
        <div className="mt-6">
          <LinkedSection target={{ kind: "fitness_workout", id: stored.id }} />
        </div>
      ) : null}

      <ActionsSheet
        open={menuOpen}
        title={stored.title}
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
      <RenameSheet
        open={renameOpen}
        title={stored.title}
        onClose={() => setRenameOpen(false)}
        onSave={(title) => void saveDetails({ title })}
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
    </div>
  );
}

function WorkoutDetailsForm({
  details,
  onChange,
}: {
  details: { title: string; calendarDate: string };
  onChange: (details: { title: string; calendarDate: string }) => void;
}) {
  const id = useId();
  return (
    <div className="mt-2 flex flex-col gap-3">
      <TextField
        label={t("fitness.workout.renameLabel")}
        value={details.title}
        maxLength={200}
        className="text-base"
        data-testid="fitness-workout-edit-title"
        error={isValidTemplateTitle(details.title) ? undefined : t("fitness.sessions.titleBlank")}
        onChange={(event) => onChange({ ...details, title: event.target.value })}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-date`} className="text-sm text-sourdine">
          {t("fitness.workout.dateLabel")}
        </label>
        <input
          id={`${id}-date`}
          type="date"
          value={details.calendarDate}
          max={localCalendarDate()}
          data-testid="fitness-workout-edit-date"
          onChange={(event) => {
            if (event.target.value !== "")
              onChange({ ...details, calendarDate: event.target.value });
          }}
          className="min-h-11 rounded-control border border-trait bg-carte px-3 text-base text-encre"
        />
      </div>
    </div>
  );
}

function RenameSheet({
  open,
  title,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onSave: (title: string) => void;
}) {
  if (!open) return null;
  return <RenameSheetBody title={title} onClose={onClose} onSave={onSave} />;
}

function RenameSheetBody({
  title,
  onClose,
  onSave,
}: {
  title: string;
  onClose: () => void;
  onSave: (title: string) => void;
}) {
  const [value, setValue] = useState(title);
  const valid = isValidTemplateTitle(value);
  const save = () => {
    if (!valid) return;
    if (value.trim() !== title) onSave(value.trim());
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={t("fitness.workout.rename")}
      testId="fitness-workout-rename-sheet"
      footer={
        <Button
          fullWidth
          disabled={!valid}
          data-testid="fitness-workout-rename-done"
          onClick={save}
        >
          {t("fitness.workout.editDone")}
        </Button>
      }
    >
      <form
        className="pb-2"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <TextField
          label={t("fitness.workout.renameLabel")}
          value={value}
          maxLength={200}
          className="text-base"
          data-testid="fitness-workout-rename-title"
          error={valid ? undefined : t("fitness.sessions.titleBlank")}
          onChange={(event) => setValue(event.target.value)}
        />
      </form>
    </Sheet>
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
