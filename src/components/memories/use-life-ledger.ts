"use client";

import { useEffect, useState } from "react";

import type { LifeLedger, LifeLedgerUseCases } from "@/application/memories-growth/life-ledger";
import { getLifeLedger } from "@/composition/client";

/** Several notifications arrive together during a sync pull: refresh once. */
const REFRESH_DEBOUNCE_MS = 120;

export type LifeLedgerState = {
  /** `undefined` until the history is read. A refresh replaces it, and never empties it. */
  ledger: LifeLedger | undefined;
  /** The device's data cannot be opened at all. */
  unreadable: boolean;
};

/**
 * The device's history, read again when a source changes (local write or sync pull) and when
 * `today` does. Null means « not known yet » (the page is prerendered).
 */
export function useLifeLedger(today: string | null): LifeLedgerState {
  const [state, setState] = useState<LifeLedgerState>({ ledger: undefined, unreadable: false });

  useEffect(() => {
    if (today === null) return;
    let stopped = false;
    let asked = 0;
    let shown = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;

    async function read(useCases: LifeLedgerUseCases) {
      const turn = (asked += 1);
      const ledger = await useCases.load();
      // A read that a newer one overtook would bring older data back.
      if (stopped || turn < shown) return;
      shown = turn;
      setState({ ledger, unreadable: false });
    }
    function fail(error: unknown) {
      console.error("Fil de vie: the history could not be read", error);
      if (!stopped) setState(({ ledger }) => ({ ledger, unreadable: ledger === undefined }));
    }

    getLifeLedger()
      .then((useCases) => {
        if (stopped) return;
        unsubscribe = useCases.subscribe(() => {
          clearTimeout(timer);
          timer = setTimeout(() => void read(useCases).catch(fail), REFRESH_DEBOUNCE_MS);
        });
        return read(useCases);
      })
      .catch(fail);

    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe?.();
    };
  }, [today]);

  return state;
}
