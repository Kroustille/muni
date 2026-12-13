"use client";

import {
  ArrowDown,
  ArrowUp,
  CalendarPlus,
  ChartLine,
  Copy,
  Ellipsis,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { DetailBackLink } from "@/components/DetailBackLink";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import {
  getFitnessProgressionUseCases,
  getFitnessScheduleUseCases,
  getFitnessSessionTemplateUseCases,
  getFitnessWorkoutUseCases,
} from "@/composition/client";
import type { RowSuggestion } from "@/application/fitness/progression";
import { rememberExerciseId } from "@/application/fitness/recent-exercises";
import { isValidTemplateTitle } from "@/application/fitness/session-template";
import type { ProgressionSuggestion } from "@/domain/fitness/progression-rules";
import { localCalendarDate, resolveTodayScheduledSessions } from "@/application/fitness/today";
import { sameTarget, targetOfRow, type ExerciseTarget } from "@/domain/fitness/exercise-target";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate, TemplateExercise } from "@/domain/fitness/session-template";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { t } from "@/i18n";
import { ActionsSheet, type SheetAction } from "./actions-sheet";
import { useStartWorkout } from "./busy-sheet";
import { ExercisePicker } from "./exercise-picker";
import { formatUpcomingDayFr } from "./fitness-format";
import { PlanSheet } from "./plan-sheet";
import { exerciseName, rowTargetSummary } from "./session-meta";
import { useDeleteSession, useDuplicateSession } from "./session-list";
import {
  applyLabel,
  SuggestionChip,
  SuggestionSheet,
  suggestionSentence,
  useSuggestionActions,
} from "./suggestion-card";
import { TargetSheet } from "./target-sheet";
import { useExerciseCatalogMap } from "./use-exercise-catalog";

const TITLE_DEBOUNCE_MS = 400;
const icon = (node: ReactNode) => node;

/** The title, saved 400 ms after the last key and on leaving; a blank one is never saved. */
function TitleField({ templateId, saved }: { templateId: string; saved: string }) {
  const id = useId();
  const [title, setTitle] = useState(saved);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    if (next === null) return;
    void getFitnessSessionTemplateUseCases().then((uc) =>
      uc.updateTemplate(templateId, { title: next }),
    );
  }, [templateId]);

  useEffect(() => flush, [flush]);

  const blank = !isValidTemplateTitle(title);
  return (
    <div className="mt-1">
      <label htmlFor={id} className="sr-only">
        {t("fitness.sessions.titleLabel")}
      </label>
      <input
        id={id}
        value={title}
        maxLength={200}
        autoComplete="off"
        enterKeyHint="done"
        aria-invalid={blank || undefined}
        aria-describedby={blank ? `${id}-hint` : undefined}
        data-testid="fitness-session-title"
        onChange={(event) => {
          const next = event.target.value;
          setTitle(next);
          clearTimeout(timer.current);
          if (!isValidTemplateTitle(next)) {
            pending.current = null;
            return;
          }
          pending.current = next.trim();
          timer.current = setTimeout(flush, TITLE_DEBOUNCE_MS);
        }}
        onBlur={flush}
        className="-mx-2 min-h-11 w-[calc(100%+1rem)] rounded-control border border-transparent bg-transparent px-2 py-1 font-display text-[1.625rem] leading-tight font-extrabold tracking-tight text-encre hover:border-trait focus:border-trait focus:bg-carte"
      />
      {blank ? (
        <p
          id={`${id}-hint`}
          className="mt-1 text-sm text-sourdine"
          data-testid="fitness-session-title-hint"
        >
          {t("fitness.sessions.titleBlank")}
        </p>
      ) : null}
    </div>
  );
}

function ExerciseRow({
  row,
  name,
  summary,
  onOpen,
  onMenu,
  badge,
}: {
  row: TemplateExercise;
  name: string;
  summary: string;
  onOpen: () => void;
  onMenu: () => void;
  badge?: ReactNode;
}) {
  return (
    <li
      className="flex items-start gap-1 border-b border-trait py-2"
      data-testid={`fitness-session-exercise-${row.key ?? row.exerciseId}`}
    >
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpen}
          className="min-h-11 w-full rounded-control px-1 py-1 text-left hover:bg-carte"
          data-testid="fitness-session-exercise-open"
        >
          <span className="block font-semibold text-encre">{name}</span>
          {summary !== "" ? (
            <span
              className="mt-0.5 block text-sm text-sourdine"
              data-testid="fitness-session-exercise-summary"
            >
              {summary}
            </span>
          ) : (
            <span className="mt-0.5 block text-sm font-semibold text-plume">
              {t("fitness.sessions.addTarget")}
            </span>
          )}
          {row.notes ? (
            <span className="mt-1 block font-voice text-sm text-encre">{row.notes}</span>
          ) : null}
        </button>
        {badge ? <div className="px-1">{badge}</div> : null}
      </div>
      <IconButton
        label={t("fitness.sessions.exerciseMenu")}
        icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
        data-testid="fitness-session-exercise-menu"
        onClick={onMenu}
      />
    </li>
  );
}

/** Séance page (019 ui-routes, FR-010 to FR-016, FR-061). */
export function SessionPage({ templateId }: { templateId: string }) {
  const router = useRouter();
  const catalog = useExerciseCatalogMap();
  const { showUndo } = useUndoDelete();
  const { start, sheet: busySheet } = useStartWorkout();
  const [template, setTemplate] = useState<FitnessSessionTemplate | null | undefined>(undefined);
  const [inProgress, setInProgress] = useState<FitnessWorkoutLog | undefined>();
  const [planned, setPlanned] = useState<FitnessScheduledSession[]>([]);
  const [todayKey] = useState(() => localCalendarDate());
  const [menuOpen, setMenuOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [rowMenu, setRowMenu] = useState<number | null>(null);
  const [targetRow, setTargetRow] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<RowSuggestion[]>([]);
  const [openSuggestion, setOpenSuggestion] = useState<ProgressionSuggestion | null>(null);

  const reload = useCallback(async () => {
    const [templates, workouts, schedule, progression] = await Promise.all([
      getFitnessSessionTemplateUseCases(),
      getFitnessWorkoutUseCases(),
      getFitnessScheduleUseCases(),
      getFitnessProgressionUseCases(),
    ]);
    const [row, logs, scheduled, skips, found] = await Promise.all([
      templates.getTemplate(templateId),
      workouts.listWorkouts(),
      schedule.listScheduled(),
      workouts.listSkips(),
      progression.suggestionsForTemplate(templateId),
    ]);
    setSuggestions(found);
    setTemplate(row === undefined || row.deletedAt !== null ? null : row);
    setInProgress(
      logs.find(
        (log) =>
          log.status === "in_progress" &&
          log.deletedAt === null &&
          log.sessionTemplateId === templateId,
      ),
    );
    // « Prochaines dates »: today's plan leaves once it was started, done or passed.
    const today = localCalendarDate();
    const settled = new Set(
      resolveTodayScheduledSessions(scheduled, row === undefined ? [] : [row], logs, skips, today)
        .filter((entry) => entry.status !== "todo")
        .map((entry) => entry.scheduled.id),
    );
    setPlanned(
      scheduled
        .filter(
          (entry) =>
            entry.sessionTemplateId === templateId &&
            entry.deletedAt === null &&
            entry.calendarDate >= today &&
            !settled.has(entry.id),
        )
        .sort((a, b) => a.calendarDate.localeCompare(b.calendarDate) || a.sortOrder - b.sortOrder),
    );
  }, [templateId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const remove = useDeleteSession(
    () => router.push("/fitness/sessions"),
    () => router.push(`/fitness/sessions/${templateId}`),
  );
  const duplicate = useDuplicateSession(() => void reload());
  const suggestionActions = useSuggestionActions({ onChange: () => void reload() });

  if (template === undefined) return <div className="p-4" />;
  if (template === null) {
    return (
      <div className="mx-auto max-w-lg p-4" data-testid="fitness-session-page">
        <DetailBackLink href="/fitness/sessions" label={t("fitness.sessions.back")} />
        <p className="mt-4 text-sourdine">{t("fitness.sessions.notFound")}</p>
      </div>
    );
  }

  const rows = template.templateExercises;
  const withTemplates = async <T,>(
    run: (uc: Awaited<ReturnType<typeof getFitnessSessionTemplateUseCases>>) => Promise<T>,
  ) => {
    const uc = await getFitnessSessionTemplateUseCases();
    const result = await run(uc);
    await reload();
    return result;
  };

  const removeRow = async (index: number) => {
    const removed = await withTemplates((uc) => uc.removeExercise(template.id, index));
    if (removed === undefined) return;
    showUndo({
      message: t("fitness.sessions.exerciseRemoved"),
      actionLabel: t("action.undo"),
      onUndo: () => withTemplates((uc) => uc.restoreExercise(template.id, removed)).then(() => {}),
    });
  };

  const saveTarget = async (index: number, target: ExerciseTarget, note: string) => {
    const row = rows[index];
    if (row === undefined) return;
    await withTemplates(async (uc) => {
      if (!sameTarget(targetOfRow(row), target)) {
        await uc.setExerciseTarget(template.id, index, target);
      }
      if (note !== (row.notes ?? "").trim()) await uc.setExerciseNotes(template.id, index, note);
    });
  };

  const plan = async (calendarDate: string) => {
    const uc = await getFitnessScheduleUseCases();
    const entry = await uc.planifier({ sessionTemplateId: template.id, calendarDate });
    await reload();
    showUndo({
      message: t("fitness.planned.added"),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        await uc.unplanifier(entry.id);
        await reload();
      },
    });
  };

  const unplan = async (id: string) => {
    const uc = await getFitnessScheduleUseCases();
    await uc.unplanifier(id);
    await reload();
    showUndo({
      message: t("fitness.planned.removed"),
      actionLabel: t("action.undo"),
      onUndo: async () => {
        await uc.restorePlanned(id);
        await reload();
      },
    });
  };

  const menuRow = rowMenu === null ? undefined : rows[rowMenu];
  const rowActions: SheetAction[] =
    rowMenu === null || menuRow === undefined
      ? []
      : [
          ...(rowMenu > 0
            ? [
                {
                  label: t("fitness.sessions.moveUp"),
                  icon: icon(<ArrowUp className="size-5" strokeWidth={1.75} />),
                  testId: "fitness-session-exercise-up",
                  onSelect: () =>
                    void withTemplates((uc) => uc.moveExercise(template.id, rowMenu, -1)),
                },
              ]
            : []),
          ...(rowMenu < rows.length - 1
            ? [
                {
                  label: t("fitness.sessions.moveDown"),
                  icon: icon(<ArrowDown className="size-5" strokeWidth={1.75} />),
                  testId: "fitness-session-exercise-down",
                  onSelect: () =>
                    void withTemplates((uc) => uc.moveExercise(template.id, rowMenu, 1)),
                },
              ]
            : []),
          {
            label: t("fitness.sessions.viewProgression"),
            icon: icon(<ChartLine className="size-5" strokeWidth={1.75} />),
            testId: "fitness-session-exercise-progression",
            onSelect: () =>
              router.push(
                `/fitness/exercises/${encodeURIComponent(menuRow.exerciseId)}/progression`,
              ),
          },
          {
            label: t("fitness.sessions.removeExercise"),
            icon: icon(<X className="size-5" strokeWidth={1.75} />),
            testId: "fitness-session-exercise-remove",
            quiet: true,
            onSelect: () => void removeRow(rowMenu),
          },
        ];

  const targetEntryRow = targetRow === null ? undefined : rows[targetRow];

  return (
    <div className="mx-auto max-w-lg p-4" data-testid="fitness-session-page">
      <div className="flex items-center justify-between gap-2">
        <DetailBackLink href="/fitness/sessions" label={t("fitness.sessions.back")} />
        <IconButton
          label={t("fitness.sessions.menu")}
          icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
          data-testid="fitness-session-menu"
          onClick={() => setMenuOpen(true)}
        />
      </div>
      <TitleField key={template.id} templateId={template.id} saved={template.title} />

      {rows.length === 0 ? (
        <p className="mt-4 text-sourdine">{t("fitness.sessions.noExercise")}</p>
      ) : (
        <ul className="mt-3" data-testid="fitness-session-exercises">
          {rows.map((row, index) => (
            <ExerciseRow
              key={row.key ?? `${row.exerciseId}-${index}`}
              row={row}
              name={exerciseName(catalog, row.exerciseId)}
              summary={rowTargetSummary(row, catalog, { withRest: true })}
              badge={(() => {
                const found = suggestions.find((entry) => entry.rowIndex === index)?.suggestion;
                return found === undefined ? undefined : (
                  <SuggestionChip
                    label={t("fitness.suggest.chip")}
                    testId="fitness-session-suggestion"
                    onOpen={() => setOpenSuggestion(found)}
                  />
                );
              })()}
              onOpen={() => setTargetRow(index)}
              onMenu={() => setRowMenu(index)}
            />
          ))}
        </ul>
      )}

      <Button
        variant="quiet"
        className="mt-2 -ml-2"
        data-testid="fitness-session-add-exercise"
        onClick={() => setPickerOpen(true)}
      >
        <Plus className="size-5" strokeWidth={1.75} aria-hidden />
        {t("fitness.sessions.addExercise")}
      </Button>

      {planned.length > 0 ? (
        <section className="mt-6" data-testid="fitness-session-upcoming">
          <h2 className="surtitre mb-2">{t("fitness.sessions.upcoming")}</h2>
          <ul>
            {planned.map((entry) => (
              <li
                key={entry.id}
                className="flex min-h-11 items-center justify-between gap-2 border-b border-trait"
              >
                <span className="text-encre">
                  {formatUpcomingDayFr(entry.calendarDate, todayKey)}
                </span>
                <Button
                  variant="quiet"
                  size="sm"
                  data-testid="fitness-session-unplan"
                  onClick={() => void unplan(entry.id)}
                >
                  {t("fitness.planned.remove")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-8">
        {inProgress !== undefined ? (
          <Button
            fullWidth
            size="lg"
            data-testid="fitness-session-resume"
            onClick={() => router.push(`/fitness/workout/${inProgress.id}`)}
          >
            {t("fitness.sessions.resume")}
          </Button>
        ) : (
          <Button
            fullWidth
            size="lg"
            disabled={rows.length === 0}
            data-testid="fitness-session-start"
            onClick={() => void start((uc) => uc.startWorkoutFromTemplate(template))}
          >
            {t("fitness.sessions.start")}
          </Button>
        )}
      </div>

      <ActionsSheet
        open={menuOpen}
        title={template.title}
        onClose={() => setMenuOpen(false)}
        testId="fitness-session-actions"
        actions={[
          {
            label: t("fitness.planned.plan"),
            icon: <CalendarPlus className="size-5" strokeWidth={1.75} />,
            testId: "fitness-session-action-plan",
            onSelect: () => setPlanOpen(true),
          },
          {
            label: t("fitness.sessions.duplicate"),
            icon: <Copy className="size-5" strokeWidth={1.75} />,
            testId: "fitness-session-action-duplicate",
            onSelect: () => void duplicate(template.id),
          },
          {
            label: t("fitness.sessions.delete"),
            icon: <Trash2 className="size-5" strokeWidth={1.75} />,
            testId: "fitness-session-action-delete",
            quiet: true,
            onSelect: () => void remove(template.id),
          },
        ]}
      />
      <ActionsSheet
        open={rowMenu !== null}
        title={menuRow === undefined ? "" : exerciseName(catalog, menuRow.exerciseId)}
        onClose={() => setRowMenu(null)}
        testId="fitness-session-exercise-actions"
        actions={rowActions}
      />
      <TargetSheet
        open={targetEntryRow !== undefined}
        title={targetEntryRow === undefined ? "" : exerciseName(catalog, targetEntryRow.exerciseId)}
        entry={targetEntryRow === undefined ? undefined : catalog.get(targetEntryRow.exerciseId)}
        target={targetEntryRow === undefined ? {} : targetOfRow(targetEntryRow)}
        note={targetEntryRow?.notes ?? ""}
        onSave={(target, note) => {
          if (targetRow !== null) void saveTarget(targetRow, target, note);
        }}
        onClose={() => setTargetRow(null)}
      />
      <SuggestionSheet
        open={openSuggestion !== null}
        title={openSuggestion === null ? "" : exerciseName(catalog, openSuggestion.from.exerciseId)}
        sentence={openSuggestion === null ? "" : suggestionSentence(openSuggestion, catalog)}
        applyText={openSuggestion === null ? "" : applyLabel(openSuggestion)}
        onApply={() => {
          if (openSuggestion !== null) void suggestionActions.apply(template.id, openSuggestion);
        }}
        onLater={() => {
          if (openSuggestion !== null) void suggestionActions.later(template.id, openSuggestion);
        }}
        onClose={() => setOpenSuggestion(null)}
      />
      <PlanSheet
        open={planOpen}
        todayKey={todayKey}
        onPlan={(date) => void plan(date)}
        onClose={() => setPlanOpen(false)}
      />
      <ExercisePicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(entry) => {
          rememberExerciseId(entry.id);
          void withTemplates((uc) => uc.addExercise(template.id, entry.id));
        }}
      />
      {busySheet}
    </div>
  );
}
