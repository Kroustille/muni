"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getFitnessWorkoutUseCases } from "@/composition/client";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { normalizeText } from "@/domain/text";
import { displayDate } from "@/components/format-date";
import { useUndoDelete } from "@/components/UndoToast";
import { t } from "@/i18n";

export default function FitnessHistoryPage() {
  const router = useRouter();
  const { showUndo } = useUndoDelete();
  const [logs, setLogs] = useState<FitnessWorkoutLog[]>([]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const uc = await getFitnessWorkoutUseCases();
    setLogs(await uc.listWorkouts());
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const filtered = useMemo(() => {
    const q = normalizeText(query.trim());
    if (!q) return logs;
    return logs.filter(
      (log) =>
        log.loggedExercises.some((ex) => normalizeText(ex.nameFrSnapshot).includes(q)) ||
        normalizeText(log.title).includes(q),
    );
  }, [logs, query]);

  const duplicate = async (sourceId: string) => {
    try {
      const uc = await getFitnessWorkoutUseCases();
      const dup = await uc.duplicateWorkoutAsTemplate(sourceId);
      router.push(`/fitness/workout/${dup.id}`);
    } catch (e) {
      // Only one workout at a time: say so, as the fitness home does.
      if (e instanceof Error && e.message === "WORKOUT_IN_PROGRESS") {
        setNotice(t("fitness.inProgress.modal"));
        return;
      }
      throw e;
    }
  };

  // A soft delete that syncs; the toast brings the séance back on every device.
  const remove = async (id: string) => {
    const uc = await getFitnessWorkoutUseCases();
    setLogs((current) => current.filter((log) => log.id !== id));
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

  return (
    <div className="mx-auto max-w-lg space-y-4 p-4" data-testid="fitness-history">
      <h1>{t("fitness.history.title")}</h1>
      <input
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
        placeholder={t("fitness.history.search")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        data-testid="fitness-history-search"
      />
      {notice !== null && (
        <p
          role="status"
          className="rounded-xl bg-aube-pale px-3 py-3 text-sm text-encre"
          data-testid="fitness-history-notice"
        >
          {notice}
        </p>
      )}
      <ul className="space-y-2">
        {filtered.map((log) => (
          <li
            key={log.id}
            className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
            data-testid="fitness-history-row"
          >
            <Link href={`/fitness/workout/${log.id}`} className="text-sm font-medium">
              {log.title} — {displayDate(log.calendarDate)}
            </Link>
            <div className="flex shrink-0 items-center gap-4">
              <button
                type="button"
                className="text-xs text-plume"
                onClick={() => void duplicate(log.id)}
              >
                {t("fitness.action.duplicate")}
              </button>
              <button
                type="button"
                className="text-xs text-sourdine"
                data-testid="fitness-history-delete"
                onClick={() => void remove(log.id)}
              >
                {t("action.delete")}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
