"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getFitnessWorkoutUseCases } from "@/composition/client";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";

/**
 * A workout, read again at every change of the device: an edit, « Annuler », a sync. `workout` is
 * undefined while loading, null when there is none; a deleted one is given with its date.
 */
export function useWorkout(id: string): {
  workout: FitnessWorkoutLog | null | undefined;
  /** Reads it back, and gives what it read. */
  refresh(): Promise<FitnessWorkoutLog | null>;
} {
  const [workout, setWorkout] = useState<FitnessWorkoutLog | null>();
  const turn = useRef(0);

  const refresh = useCallback(async () => {
    const mine = (turn.current += 1);
    const row = (await (await getFitnessWorkoutUseCases()).getWorkout(id)) ?? null;
    if (mine === turn.current) setWorkout(row);
    return row;
  }, [id]);

  useEffect(() => {
    let left = false;
    let stop = () => {};
    const again = () => void refresh();
    void getFitnessWorkoutUseCases().then((useCases) => {
      if (left) return;
      stop = useCases.subscribeWorkouts(again);
      again();
    });
    return () => {
      left = true;
      stop();
      // A reading still on its way is for the page just left.
      turn.current += 1;
    };
  }, [refresh]);

  return { workout, refresh };
}
