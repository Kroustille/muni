"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  getPracticeExerciseUseCases,
  getPracticeInstrumentUseCases,
  getPracticeLogUseCases,
} from "@/composition/client";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeInstrument } from "@/domain/practice-instrument";
import type { PracticeLog } from "@/domain/practice-log";

export type ExerciseReading = {
  /** Deleted ones included; null when there is none. */
  exercise: PracticeExercise | null;
  /** Live ones, in display order. */
  instruments: PracticeInstrument[];
  logs: PracticeLog[];
};

const practiceUseCases = () =>
  Promise.all([
    getPracticeExerciseUseCases(),
    getPracticeInstrumentUseCases(),
    getPracticeLogUseCases(),
  ]);

/**
 * An exercise with the instruments and the logs its page needs, read again at every change of the
 * device: an edit, « Annuler », a sync. `reading` is undefined while loading.
 */
export function useExercise(id: string): {
  reading: ExerciseReading | undefined;
  refresh(): Promise<void>;
} {
  const [reading, setReading] = useState<ExerciseReading>();
  const turn = useRef(0);

  const refresh = useCallback(async () => {
    const mine = (turn.current += 1);
    const [exerciseUc, instrumentUc, logUc] = await practiceUseCases();
    const [exercise, instruments, logs] = await Promise.all([
      exerciseUc.getExercise(id),
      instrumentUc.listInstruments(),
      logUc.listLogs(),
    ]);
    if (mine !== turn.current) return;
    setReading({
      exercise: exercise ?? null,
      instruments: instruments.filter((row) => row.deletedAt === null),
      logs,
    });
  }, [id]);

  useEffect(() => {
    let left = false;
    let stops: (() => void)[] = [];
    const again = () => void refresh();
    void practiceUseCases().then(([exerciseUc, instrumentUc, logUc]) => {
      if (left) return;
      stops = [
        exerciseUc.subscribeExercises(again),
        instrumentUc.subscribeInstruments(again),
        logUc.subscribeLogs(again),
      ];
      again();
    });
    return () => {
      left = true;
      for (const stop of stops) stop();
      // A reading still on its way is for the page just left.
      turn.current += 1;
    };
  }, [refresh]);

  return { reading, refresh };
}
