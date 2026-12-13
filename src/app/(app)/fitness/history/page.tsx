"use client";

import { BookmarkPlus, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fieldClasses } from "@/components/ui/field-styles";
import { getFitnessSessionTemplateUseCases, getFitnessWorkoutUseCases } from "@/composition/client";
import { localCalendarDate } from "@/application/fitness/today";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { workoutSummary } from "@/domain/fitness/workout-summary";
import { normalizeText } from "@/domain/text";
import { DetailBackLink } from "@/components/DetailBackLink";
import { useUndoDelete } from "@/components/UndoToast";
import { Chip } from "@/components/ui/Chip";
import { ActionsSheet, type SheetAction } from "@/components/fitness/actions-sheet";
import { useStartWorkout } from "@/components/fitness/busy-sheet";
import { formatWorkoutSummary } from "@/components/fitness/fitness-format";
import { FitnessRow } from "@/components/fitness/fitness-row";
import { formatCalendarDateFr } from "@/i18n/format";
import { t } from "@/i18n";

const STATUS_LABEL = {
  inProgress: "fitness.history.status.inProgress",
  abandoned: "fitness.history.status.abandoned",
} as const;

export default function FitnessHistoryPage() {
  const router = useRouter();
  const { showUndo } = useUndoDelete();
  const { start, sheet: busySheet } = useStartWorkout();
  const [logs, setLogs] = useState<FitnessWorkoutLog[] | null>(null);
  const [query, setQuery] = useState("");
  const [menuFor, setMenuFor] = useState<FitnessWorkoutLog | null>(null);
  const [todayKey] = useState(() => localCalendarDate());

  const reload = useCallback(async () => {
    const uc = await getFitnessWorkoutUseCases();
    setLogs(await uc.listWorkouts());
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const filtered = useMemo(() => {
    const all = logs ?? [];
    const q = normalizeText(query.trim());
    if (!q) return all;
    return all.filter(
      (log) =>
        log.loggedExercises.some((ex) => normalizeText(ex.nameFrSnapshot).includes(q)) ||
        normalizeText(log.title).includes(q),
    );
  }, [logs, query]);

  // A soft delete that syncs; the toast brings the séance back on every device.
  const remove = async (id: string) => {
    const uc = await getFitnessWorkoutUseCases();
    setLogs((current) => (current ?? []).filter((log) => log.id !== id));
    await uc.deleteWorkout(id);
    showUndo({
      message: t("fitness.history.deleted"),
      actionLabel: t("action.undo"),
      onUndo: async () => {
        await uc.restoreWorkout(id);
        await reload();
      },
    });
  };

  const saveAsSession = async (id: string) => {
    const uc = await getFitnessWorkoutUseCases();
    const template = await uc.saveWorkoutAsTemplate(id);
    showUndo({
      message: t("fitness.history.savedAsSession"),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        const templates = await getFitnessSessionTemplateUseCases();
        await templates.deleteTemplate(template.id);
      },
    });
  };

  const actions = (log: FitnessWorkoutLog): SheetAction[] => [
    ...(log.status === "in_progress"
      ? []
      : [
          {
            label: t("fitness.history.redo"),
            icon: <RotateCcw className="size-5" strokeWidth={1.75} />,
            testId: "fitness-history-action-redo",
            onSelect: () => void start((uc) => uc.redoWorkout(log.id)),
          },
        ]),
    {
      label: t("fitness.history.saveAsSession"),
      icon: <BookmarkPlus className="size-5" strokeWidth={1.75} />,
      testId: "fitness-history-action-save",
      onSelect: () => void saveAsSession(log.id),
    },
    {
      label: t("fitness.history.delete"),
      icon: <Trash2 className="size-5" strokeWidth={1.75} />,
      testId: "fitness-history-action-delete",
      quiet: true,
      onSelect: () => void remove(log.id),
    },
  ];

  return (
    <div className="mx-auto max-w-lg p-4" data-testid="fitness-history">
      <DetailBackLink href="/fitness" label={t("fitness.workout.back")} />
      <h1 className="mt-1 mb-3">{t("fitness.history.title")}</h1>
      <input
        type="search"
        className={fieldClasses({ className: "w-full" })}
        placeholder={t("fitness.history.search")}
        aria-label={t("fitness.history.search")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        data-testid="fitness-history-search"
      />
      {logs !== null && logs.length === 0 ? (
        <p className="mt-4 text-sourdine">{t("fitness.history.empty")}</p>
      ) : null}
      <ul className="mt-2">
        {filtered.map((log) => {
          const summary = workoutSummary(log);
          return (
            <FitnessRow
              key={log.id}
              href={`/fitness/workout/${log.id}`}
              title={log.title}
              meta={`${formatCalendarDateFr(log.calendarDate, todayKey)} · ${formatWorkoutSummary(summary)}`}
              chip={
                summary.status === null ? null : (
                  <Chip domain="fitness">{t(STATUS_LABEL[summary.status])}</Chip>
                )
              }
              menuLabel={t("fitness.history.menu")}
              menuTestId="fitness-history-row-menu"
              onMenu={() => setMenuFor(log)}
              onSwipeDelete={() => remove(log.id)}
              testId="fitness-history-row"
              deleteTestId="fitness-history-row-delete"
            />
          );
        })}
      </ul>
      <ActionsSheet
        open={menuFor !== null}
        title={menuFor?.title ?? ""}
        onClose={() => setMenuFor(null)}
        testId="fitness-history-actions"
        actions={menuFor === null ? [] : actions(menuFor)}
      />
      {busySheet}
    </div>
  );
}
