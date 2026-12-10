"use client";

import { useEffect, useRef } from "react";
import { getPracticeLogUseCases } from "@/composition/client";

/**
 * Calls `onChange` whenever the device's practice logs change, a pull included: a day practised
 * on another device shows on an open exercise page or hub without leaving it.
 */
export function useOnLogsChange(onChange: () => void): void {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });

  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;
    void getPracticeLogUseCases().then((useCases) => {
      if (!cancelled) stop = useCases.subscribeLogs(() => latest.current());
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
}
