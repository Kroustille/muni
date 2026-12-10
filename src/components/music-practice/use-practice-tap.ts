"use client";

import { useCallback, useState } from "react";

import { getPracticeLogUseCases } from "@/composition/client";
import { useUndoDelete } from "@/components/UndoToast";
import { localCalendarDate } from "@/domain/music-practice-dates";
import {
  lastUsedInstrumentId,
  resolveTapInstrument,
} from "@/domain/music-practice/exercise-practice";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeInstrument } from "@/domain/practice-instrument";
import type { PracticeLog } from "@/domain/practice-log";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";

/** A tap waiting for its instrument (the exercise has none and there are several). */
export type PendingTap = { exerciseId: string; date: string; options: string[] };

export type RecordInput = {
  exercise: PracticeExercise;
  date: string;
  instrumentId: string | null;
  note?: string;
};

function toastFor(date: string): string {
  const today = localCalendarDate();
  return date === today
    ? t("musicPractice.exercise.practisedToast")
    : t("musicPractice.exercise.practisedOnToast").replace(
        "{date}",
        formatCalendarDateFr(date, today),
      );
}

/**
 * One-tap « Pratiqué » shared by the exercise page, the library rows and the planned rows: resolves
 * the instrument (or opens the chooser), records, offers « Annuler » for 5 s, and takes it back.
 */
export function usePracticeTap({
  instruments,
  logs,
  onChanged,
}: {
  /** Live instruments, in display order. */
  instruments: readonly PracticeInstrument[];
  logs: readonly PracticeLog[];
  onChanged: () => Promise<void> | void;
}) {
  const { showUndo } = useUndoDelete();
  const [pending, setPending] = useState<PendingTap | null>(null);
  const [busy, setBusy] = useState(false);

  const record = useCallback(
    async ({ exercise, date, instrumentId, note }: RecordInput) => {
      setBusy(true);
      try {
        const uc = await getPracticeLogUseCases();
        const result = await uc.markExercisePractised({
          exerciseId: exercise.id,
          exerciseTitle: exercise.title,
          instrumentId,
          date,
          note,
        });
        setPending(null);
        if (result.kind === "recorded") {
          showUndo({
            message: toastFor(date),
            actionLabel: t("action.cancel"),
            onUndo: async () => {
              await uc.unmarkExercisePractised({
                exerciseId: exercise.id,
                exerciseTitle: exercise.title,
                date,
                instrumentId,
              });
              await onChanged();
            },
          });
        }
        await onChanged();
      } finally {
        setBusy(false);
      }
    },
    [onChanged, showUndo],
  );

  /** Records on the resolved instrument, or opens the chooser (last used first). */
  const tap = useCallback(
    async (exercise: PracticeExercise, date: string) => {
      const resolved = resolveTapInstrument({
        exerciseInstrumentId: exercise.instrumentId,
        instrumentIds: instruments.map((row) => row.id),
        lastUsedInstrumentId: lastUsedInstrumentId(logs, exercise.id),
      });
      if (resolved.kind === "choose") {
        setPending({ exerciseId: exercise.id, date, options: resolved.options });
        return;
      }
      await record({ exercise, date, instrumentId: resolved.instrumentId });
    },
    [instruments, logs, record],
  );

  /** Takes the day back: one instrument's log, or every instrument's when omitted. */
  const untap = useCallback(
    async (exercise: PracticeExercise, date: string, instrumentId?: string | null) => {
      setBusy(true);
      try {
        setPending(null);
        const uc = await getPracticeLogUseCases();
        await uc.unmarkExercisePractised({
          exerciseId: exercise.id,
          exerciseTitle: exercise.title,
          date,
          instrumentId,
        });
        await onChanged();
      } finally {
        setBusy(false);
      }
    },
    [onChanged],
  );

  const chooserOptions = (tapPending: PendingTap) =>
    tapPending.options
      .map((id) => instruments.find((row) => row.id === id))
      .filter((row): row is PracticeInstrument => row !== undefined)
      .map((row) => ({ id: row.id, name: row.name }));

  return {
    pending,
    busy,
    tap,
    untap,
    record,
    chooserOptions,
    cancel: () => setPending(null),
  };
}
