import { useCallback, useEffect, useRef, type RefObject } from "react";

import { giveFocusBack } from "@/components/direct-edit/direct-edit-scope";

/** How long the page may take to read a pick back from the device. */
const READ_BACK_MS = 1000;

/** What holds the focus of a field: its own button, else its « + », else the line it folds in. */
function holderOf(root: HTMLElement, field: string): HTMLElement | null {
  const name = CSS.escape(field);
  return (
    root.querySelector<HTMLElement>(`[data-field="${name}"] button`) ??
    root.querySelector<HTMLElement>(`[data-add="${name}"]`) ??
    root.querySelector<HTMLElement>("[data-testid=edit-add-more]")
  );
}

/**
 * The « + », the line or the button just pressed goes once its change is read back, and the focus
 * with it: whatever took its place gets it (028 FR-031). Call it when a sheet closes, or with the
 * press that adds or removes the field.
 */
export function useFocusHandOver(root: RefObject<HTMLElement | null>): (field: string) => void {
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  return useCallback(
    (field: string) => {
      stop.current?.();
      const box = root.current;
      if (box === null) return;
      const follow = () => {
        if (document.activeElement !== document.body) return;
        const next = holderOf(box, field);
        if (next !== null) giveFocusBack(next);
      };
      const observer = new MutationObserver(follow);
      observer.observe(box, { childList: true, subtree: true });
      const timer = setTimeout(() => stop.current?.(), READ_BACK_MS);
      stop.current = () => {
        observer.disconnect();
        clearTimeout(timer);
        stop.current = null;
      };
    },
    [root],
  );
}
