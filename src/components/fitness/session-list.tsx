"use client";

import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { DetailBackLink } from "@/components/DetailBackLink";
import { useUndoDelete } from "@/components/UndoToast";
import { IconButton } from "@/components/ui/IconButton";
import { getFitnessSessionTemplateUseCases, getFitnessWorkoutUseCases } from "@/composition/client";
import { localCalendarDate } from "@/application/fitness/today";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { t } from "@/i18n";
import { ActionsSheet } from "./actions-sheet";
import { fillMessage } from "./fitness-format";
import { FitnessRow } from "./fitness-row";
import { NewSessionSheet } from "./new-session-sheet";
import { sessionLastDone, sessionTargetsLine, sortedTemplates } from "./session-meta";
import { useExerciseCatalogMap } from "./use-exercise-catalog";

/** Deletes a séance with its planned dates, and offers « Annuler » (FR-001, FR-002). */
export function useDeleteSession(onChange: () => void, onRestored: () => void = onChange) {
  const { showUndo } = useUndoDelete();
  return useCallback(
    async (id: string) => {
      const uc = await getFitnessSessionTemplateUseCases();
      const { plannedIds } = await uc.deleteTemplate(id);
      onChange();
      showUndo({
        message: t("fitness.sessions.deleted"),
        actionLabel: t("action.undo"),
        onUndo: async () => {
          await uc.restoreTemplate(id, { plannedIds });
          onRestored();
        },
      });
    },
    [onChange, onRestored, showUndo],
  );
}

/** Duplicates a séance; « Annuler » removes the copy. */
export function useDuplicateSession(onChange: () => void) {
  const { showUndo } = useUndoDelete();
  return useCallback(
    async (id: string) => {
      const uc = await getFitnessSessionTemplateUseCases();
      const copy = await uc.duplicateTemplate(id, (title) =>
        fillMessage(t("fitness.sessions.copyTitle"), { title }),
      );
      onChange();
      showUndo({
        message: t("fitness.sessions.duplicated"),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await uc.deleteTemplate(copy.id);
          onChange();
        },
      });
      return copy;
    },
    [onChange, showUndo],
  );
}

/** « Tes séances » (019 ui-routes): one row per séance, swipe left or « ⋯ » to delete. */
export function SessionList() {
  const catalog = useExerciseCatalogMap();
  const [templates, setTemplates] = useState<FitnessSessionTemplate[] | null>(null);
  const [logs, setLogs] = useState<FitnessWorkoutLog[]>([]);
  const [menuFor, setMenuFor] = useState<FitnessSessionTemplate | null>(null);
  const [creating, setCreating] = useState(false);
  const [todayKey] = useState(() => localCalendarDate());

  const reload = useCallback(async () => {
    const [templateUseCases, workoutUseCases] = await Promise.all([
      getFitnessSessionTemplateUseCases(),
      getFitnessWorkoutUseCases(),
    ]);
    const [all, workouts] = await Promise.all([
      templateUseCases.listTemplates(),
      workoutUseCases.listWorkouts(),
    ]);
    setTemplates(sortedTemplates(all));
    setLogs(workouts);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const remove = useDeleteSession(() => void reload());
  const duplicate = useDuplicateSession(() => void reload());
  const move = async (id: string, direction: -1 | 1) => {
    const uc = await getFitnessSessionTemplateUseCases();
    await uc.moveTemplate(id, direction);
    await reload();
  };

  const list = templates ?? [];
  const index = menuFor === null ? -1 : list.findIndex((row) => row.id === menuFor.id);

  return (
    <div className="mx-auto max-w-lg p-4" data-testid="fitness-session-list-page">
      <DetailBackLink href="/fitness" label={t("fitness.workout.back")} />
      <header className="mt-1 mb-3 flex items-center justify-between gap-2">
        <h1>{t("fitness.sessions.listTitle")}</h1>
        <IconButton
          label={t("fitness.sessions.new")}
          icon={<Plus className="size-5" strokeWidth={1.75} />}
          data-testid="fitness-new-session"
          onClick={() => setCreating(true)}
        />
      </header>
      {templates !== null && list.length === 0 ? (
        <p className="text-sourdine">{t("fitness.home.sessions.empty")}</p>
      ) : null}
      <ul>
        {list.map((template) => (
          <FitnessRow
            key={template.id}
            href={`/fitness/sessions/${template.id}`}
            title={template.title}
            meta={sessionTargetsLine(template, catalog)}
            chip={
              <span className="text-[0.8125rem] text-sourdine">
                {sessionLastDone(template.id, logs, todayKey)}
              </span>
            }
            menuLabel={t("fitness.sessions.menu")}
            menuTestId="fitness-session-row-menu"
            onMenu={() => setMenuFor(template)}
            onSwipeDelete={() => remove(template.id)}
            testId="fitness-session-row"
            deleteTestId="fitness-session-row-delete"
          />
        ))}
      </ul>
      <ActionsSheet
        open={menuFor !== null}
        title={menuFor?.title ?? ""}
        onClose={() => setMenuFor(null)}
        testId="fitness-session-actions"
        actions={
          menuFor === null
            ? []
            : [
                ...(index > 0
                  ? [
                      {
                        label: t("fitness.sessions.moveUp"),
                        icon: <ArrowUp className="size-5" strokeWidth={1.75} />,
                        testId: "fitness-session-action-up",
                        onSelect: () => void move(menuFor.id, -1),
                      },
                    ]
                  : []),
                ...(index >= 0 && index < list.length - 1
                  ? [
                      {
                        label: t("fitness.sessions.moveDown"),
                        icon: <ArrowDown className="size-5" strokeWidth={1.75} />,
                        testId: "fitness-session-action-down",
                        onSelect: () => void move(menuFor.id, 1),
                      },
                    ]
                  : []),
                {
                  label: t("fitness.sessions.duplicate"),
                  icon: <Copy className="size-5" strokeWidth={1.75} />,
                  testId: "fitness-session-action-duplicate",
                  onSelect: () => void duplicate(menuFor.id),
                },
                {
                  label: t("fitness.sessions.delete"),
                  icon: <Trash2 className="size-5" strokeWidth={1.75} />,
                  testId: "fitness-session-action-delete",
                  quiet: true,
                  onSelect: () => void remove(menuFor.id),
                },
              ]
        }
      />
      <NewSessionSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
