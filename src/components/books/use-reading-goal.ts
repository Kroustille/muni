"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getReadingSettingsUseCases } from "@/composition/client";

/**
 * The books wanted in a year, read again at every change of the device (« Annuler » from another
 * page too). `target` is undefined while loading, null without a goal.
 */
export function useReadingGoal(year: number): {
  target: number | null | undefined;
  refresh(): Promise<void>;
} {
  const [target, setTarget] = useState<number | null>();
  const turn = useRef(0);

  const refresh = useCallback(async () => {
    const mine = (turn.current += 1);
    const settings = await getReadingSettingsUseCases();
    const goal = await settings.getAnnualGoal(year);
    if (mine === turn.current) setTarget(goal?.targetCount ?? null);
  }, [year]);

  useEffect(() => {
    let left = false;
    let stop: (() => void) | undefined;
    void getReadingSettingsUseCases().then((settings) => {
      if (left) return;
      stop = settings.subscribe(() => void refresh());
      void refresh();
    });
    return () => {
      left = true;
      stop?.();
      // A reading still on its way is for the page just left.
      turn.current += 1;
    };
  }, [refresh]);

  return { target, refresh };
}
