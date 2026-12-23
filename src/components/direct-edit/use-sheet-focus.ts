"use client";

import { useEffect, useRef, useState } from "react";

import { giveFocusBack } from "./direct-edit-scope";

const shown = (selector: string): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((element) =>
    element.checkVisibility(),
  ) ?? null;

/** About half a second. */
const FRAMES = 30;

/**
 * The focus after a sheet, or a yes / no, that filled or emptied its field (028 FR-031): the « + » or the line
 * that opened it may be gone, and the other one takes it. `filled`: the page shows a value.
 */
export function useSheetFocus(
  field: string,
  filled: boolean,
): {
  /** What the last choice leaves: known before the page has read it back. */
  leaves(filled: boolean): void;
  closed(): void;
} {
  const [closings, setClosings] = useState(0);
  const lost = useRef(false);
  const expected = useRef<boolean | null>(null);

  useEffect(() => {
    if (!lost.current) return;
    // Saved, not read back yet: the button that has the focus now is about to go.
    if (expected.current !== null && expected.current !== filled) return;
    expected.current = null;
    const own = `[data-field="${CSS.escape(field)}"]`;
    let frame = 0;
    let left = FRAMES;
    /** True once the focus is settled, or has nowhere to go yet. */
    const settled = (): boolean => {
      const active = document.activeElement;
      // The sheet on its way out still has the focus, and holds the page behind it.
      if (active?.closest("dialog")) return false;
      if (active !== document.body) {
        lost.current = false;
        return true;
      }
      const next =
        shown(
          `${own} [data-testid="edit-open"], ${own} [data-testid="edit-change"], ${own}[data-pattern="toggle"] button`,
        ) ??
        shown(`[data-add="${CSS.escape(field)}"]`) ??
        shown(`[data-add], [data-testid="edit-add-more"]`);
      if (next === null) return true;
      giveFocusBack(next);
      if (document.activeElement !== next) return false;
      lost.current = false;
      return true;
    };
    const give = () => {
      if (settled()) return;
      if (left === 0) {
        lost.current = false;
        return;
      }
      left -= 1;
      frame = requestAnimationFrame(give);
    };
    give();
    return () => cancelAnimationFrame(frame);
  }, [closings, filled, field]);

  const [handle] = useState(() => ({
    leaves(next: boolean) {
      expected.current = next;
    },
    closed() {
      lost.current = true;
      setClosings((count) => count + 1);
    },
  }));
  return handle;
}
