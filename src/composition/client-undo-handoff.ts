import { createSessionUndoHandoff } from "../adapters/browser/undo-handoff";
import type { UndoHandoffStore } from "../application/ports/undo-handoff";

let undoHandoff: UndoHandoffStore | undefined;

/** « Annuler » across a full page load (028 FR-021), in the tab's session storage. */
export function getUndoHandoff(): UndoHandoffStore {
  undoHandoff ??= createSessionUndoHandoff({
    storage: () => (typeof window === "undefined" ? null : window.sessionStorage),
    now: () => Date.now(),
  });
  return undoHandoff;
}
