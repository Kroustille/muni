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
import { useState, type ReactNode } from "react";
import { DetailBackLink } from "@/components/DetailBackLink";
import { DirectEditScope } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { GoneRestore } from "@/components/direct-edit/gone-restore";
import { leaveOpenField } from "@/components/direct-edit/open-field";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Toast } from "@/components/ui/Toast";
import {
  getFitnessScheduleUseCases,
  getFitnessSessionTemplateUseCases,
} from "@/composition/client";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import type { FieldEdit } from "@/application/direct-edit/types";
import { rememberExerciseId } from "@/application/fitness/recent-exercises";
import {
  templateRowIndex,
  type FitnessSessionTemplateUseCases,
  type SessionTemplatePatch,
  type TemplateRowRef,
} from "@/application/fitness/session-template";
import type { ProgressionSuggestion } from "@/domain/fitness/progression-rules";
import { localCalendarDate } from "@/application/fitness/today";
import { sameTarget, targetOfRow, type ExerciseTarget } from "@/domain/fitness/exercise-target";
import type { FitnessSessionTemplate, TemplateExercise } from "@/domain/fitness/session-template";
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
import { useSession, type SessionReading } from "./use-session";

const icon = (node: ReactNode) => node;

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
          className="min-h-11 w-full rounded-control px-1 py-1 text-left wrap-anywhere hover:bg-carte"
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

const LIST_HREF = "/fitness/sessions";
const PAGE = "mx-auto max-w-lg p-4";

/** An exercise with its key, which follows it when the order changes elsewhere. */
const refOf = (row: TemplateExercise, index: number): TemplateRowRef => row.key ?? index;

/** `change` may run twice: a pure function. */
const sessionEdit = (id: string, patch: SessionTemplatePatch): FieldEdit => ({
  owner: { kind: "session_template", id },
  change: () => patch,
});

/**
 * Séance page (019 ui-routes, FR-010 to FR-016, FR-061). Its title is edited where it is read
 * (028); an exercise's target and note, in the sheet its row opens.
 */
export function SessionPage({ templateId }: { templateId: string }) {
  return (
    <DirectEditScope key={templateId} owner={{ kind: "session_template", id: templateId }}>
      <SessionView templateId={templateId} />
    </DirectEditScope>
  );
}

function SessionView({ templateId }: { templateId: string }) {
  const reading = useSession(templateId);
  const { shown, removedHere, setRemovedHere } = useLastLive(reading?.template);

  // Deleted here: the list is on its way, with « Annuler ».
  if (reading === undefined || (shown === null && removedHere)) return <div className={PAGE} />;
  if (shown === null) return <GoneSession id={templateId} exists={reading.template !== null} />;
  return <LiveSession {...reading} template={shown} onRemoved={setRemovedHere} />;
}

function Back() {
  return <DetailBackLink href={LIST_HREF} label={t("fitness.sessions.back")} />;
}

/** Deleted, or never there. */
function GoneSession({ id, exists }: { id: string; exists: boolean }) {
  return (
    <div className={PAGE} data-testid="fitness-session-page">
      <Back />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="fitness-session-gone">
          {t(exists ? "edit.gone" : "fitness.sessions.notFound")}
        </p>
        {exists ? <GoneRestore owner={{ kind: "session_template", id }} /> : null}
      </div>
    </div>
  );
}

/** The exercise whose sheet is open, as it was read when it opened. */
type OpenTarget = { ref: TemplateRowRef; index: number; row: TemplateExercise };

function LiveSession({
  template,
  inProgress,
  planned,
  suggestions,
  onRemoved,
}: SessionReading & {
  template: FitnessSessionTemplate;
  onRemoved(removed: boolean): void;
}) {
  const { id } = template;
  const router = useRouter();
  const catalog = useExerciseCatalogMap();
  const { showUndo } = useUndoDelete();
  const { start, sheet: busySheet } = useStartWorkout();
  const [todayKey] = useState(() => localCalendarDate());
  const [menuOpen, setMenuOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [rowMenu, setRowMenu] = useState<TemplateRowRef | null>(null);
  const [target, setTarget] = useState<OpenTarget | null>(null);
  const [openSuggestion, setOpenSuggestion] = useState<ProgressionSuggestion | null>(null);
  const [failed, setFailed] = useState(false);

  // The page follows its store: nothing to read again after a write.
  const nothing = () => {};
  const removeSession = useDeleteSession(
    () => router.push(LIST_HREF),
    () => router.push(`${LIST_HREF}/${id}`),
  );
  const duplicate = useDuplicateSession(nothing);
  const suggestionActions = useSuggestionActions({ onChange: nothing });

  const rows = template.templateExercises;
  const run = async (task: () => Promise<unknown>) => {
    setFailed(false);
    try {
      await task();
    } catch {
      setFailed(true);
    }
  };
  const withTemplates = (task: (uc: FitnessSessionTemplateUseCases) => Promise<unknown>) =>
    void run(async () => task(await getFitnessSessionTemplateUseCases()));

  const remove = () =>
    run(async () => {
      onRemoved(true);
      try {
        await removeSession(id);
      } catch (error) {
        onRemoved(false);
        throw error;
      }
    });

  const removeRow = (ref: TemplateRowRef) =>
    withTemplates(async (uc) => {
      const removed = await uc.removeExercise(id, ref);
      if (removed === undefined) return;
      showUndo({
        message: t("fitness.sessions.exerciseRemoved"),
        actionLabel: t("action.undo"),
        onUndo: async () => void (await uc.restoreExercise(id, removed)),
      });
    });

  /** Only what was changed in the sheet: the rest may have changed elsewhere while it was open. */
  const saveTarget = ({ ref, index, row }: OpenTarget, next: ExerciseTarget, note: string) => {
    const newTarget = !sameTarget(targetOfRow(row), next);
    const newNote = note !== (row.notes ?? "").trim();
    if (!newTarget && !newNote) return;
    withTemplates(async (uc) => {
      // Removed elsewhere meanwhile: it comes back at its place, with the words.
      if (templateRowIndex(rows, ref) < 0) await uc.restoreExercise(id, { index, row });
      if (newTarget) await uc.setExerciseTarget(id, ref, next);
      if (newNote) await uc.setExerciseNotes(id, ref, note);
    });
  };

  /** The title may still be open, or on its way to the device. */
  const startNow = () =>
    start(async (uc) => {
      await leaveOpenField();
      const now = await (await getFitnessSessionTemplateUseCases()).getTemplate(id);
      return uc.startWorkoutFromTemplate(now ?? template);
    });

  const plan = (calendarDate: string) =>
    run(async () => {
      const uc = await getFitnessScheduleUseCases();
      const entry = await uc.planifier({ sessionTemplateId: id, calendarDate });
      showUndo({
        message: t("fitness.planned.added"),
        actionLabel: t("action.cancel"),
        onUndo: () => uc.unplanifier(entry.id),
      });
    });

  const unplan = (plannedId: string) =>
    run(async () => {
      const uc = await getFitnessScheduleUseCases();
      await uc.unplanifier(plannedId);
      showUndo({
        message: t("fitness.planned.removed"),
        actionLabel: t("action.undo"),
        onUndo: async () => void (await uc.restorePlanned(plannedId)),
      });
    });

  const menuIndex = rowMenu === null ? -1 : templateRowIndex(rows, rowMenu);
  const menuRow = rows[menuIndex];
  const rowActions: SheetAction[] =
    rowMenu === null || menuRow === undefined
      ? []
      : [
          ...(menuIndex > 0
            ? [
                {
                  label: t("fitness.sessions.moveUp"),
                  icon: icon(<ArrowUp className="size-5" strokeWidth={1.75} />),
                  testId: "fitness-session-exercise-up",
                  onSelect: () => withTemplates((uc) => uc.moveExercise(id, rowMenu, -1)),
                },
              ]
            : []),
          ...(menuIndex < rows.length - 1
            ? [
                {
                  label: t("fitness.sessions.moveDown"),
                  icon: icon(<ArrowDown className="size-5" strokeWidth={1.75} />),
                  testId: "fitness-session-exercise-down",
                  onSelect: () => withTemplates((uc) => uc.moveExercise(id, rowMenu, 1)),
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
            onSelect: () => removeRow(rowMenu),
          },
        ];

  return (
    <div className={PAGE} data-editing="direct" data-testid="fitness-session-page">
      <div className="flex items-center justify-between gap-2">
        <Back />
        <IconButton
          label={t("fitness.sessions.menu")}
          icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
          data-testid="fitness-session-menu"
          onClick={() => setMenuOpen(true)}
        />
      </div>
      <header className="mt-1 mb-3 flex flex-col gap-1">
        <DirectText
          field="title"
          name={t("edit.name.title")}
          as="h1"
          value={template.title}
          rules={TEXT_RULES.session_template.title!}
          className="text-2xl leading-[1.1] tracking-[-0.01em]"
          frame={(words) => <div data-testid="fitness-session-title">{words}</div>}
          edit={(value) => sessionEdit(id, { title: value ?? "" })}
          messages={{
            changed: t("edit.saved.title"),
            tooLong: t("fitness.sessions.titleTooLong"),
          }}
        />
        <UnfinishedOffer field="title" />
        <EditHint />
      </header>

      {rows.length === 0 ? (
        <p className="mt-4 text-sourdine">{t("fitness.sessions.noExercise")}</p>
      ) : (
        <ul
          className="mt-3"
          data-field="exercises"
          data-pattern="rows"
          data-testid="fitness-session-exercises"
        >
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
              onOpen={() => setTarget({ ref: refOf(row, index), index, row })}
              onMenu={() => setRowMenu(refOf(row, index))}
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
            onClick={() => void startNow()}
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
            onSelect: () => void run(() => duplicate(id)),
          },
          {
            label: t("fitness.sessions.delete"),
            icon: <Trash2 className="size-5" strokeWidth={1.75} />,
            testId: "fitness-session-action-delete",
            quiet: true,
            onSelect: () => void remove(),
          },
        ]}
      />
      <ActionsSheet
        open={menuRow !== undefined}
        title={menuRow === undefined ? "" : exerciseName(catalog, menuRow.exerciseId)}
        onClose={() => setRowMenu(null)}
        testId="fitness-session-exercise-actions"
        actions={rowActions}
      />
      <TargetSheet
        open={target !== null}
        title={target === null ? "" : exerciseName(catalog, target.row.exerciseId)}
        entry={target === null ? undefined : catalog.get(target.row.exerciseId)}
        target={target === null ? {} : targetOfRow(target.row)}
        note={target?.row.notes ?? ""}
        onSave={(next, note) => {
          if (target !== null) saveTarget(target, next, note);
        }}
        onClose={() => setTarget(null)}
      />
      <SuggestionSheet
        open={openSuggestion !== null}
        title={openSuggestion === null ? "" : exerciseName(catalog, openSuggestion.from.exerciseId)}
        sentence={openSuggestion === null ? "" : suggestionSentence(openSuggestion, catalog)}
        applyText={openSuggestion === null ? "" : applyLabel(openSuggestion)}
        onApply={() => {
          if (openSuggestion !== null) void run(() => suggestionActions.apply(id, openSuggestion));
        }}
        onLater={() => {
          if (openSuggestion !== null) void run(() => suggestionActions.later(id, openSuggestion));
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
          withTemplates((uc) => uc.addExercise(id, entry.id));
        }}
      />
      {busySheet}
      {failed ? (
        <div role="alert">
          <Toast message={t("edit.failed")} />
        </div>
      ) : null}
    </div>
  );
}
