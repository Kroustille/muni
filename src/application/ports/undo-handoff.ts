import type { UndoPlan } from "@/application/direct-edit/types";

/** A saved change, named in a few words, with what « Annuler » puts back (028 FR-021). */
export type UndoableChange = {
  message: string;
  undo: UndoPlan;
  /** A second line, e.g. « Ce texte avait aussi changé ailleurs. ». */
  note?: string;
};

/**
 * « Annuler » follows the owner to the next page when the browser opens it as a new document
 * (offline, 023). Synchronous on purpose: the page writes it while it is leaving.
 */
export interface UndoHandoffStore {
  save(change: UndoableChange): void;
  /** The change the previous page left, once; null when there is none, or too old. */
  take(): UndoableChange | null;
  /** Whether `take()` would give one, without taking it. */
  waiting(): boolean;
  /** Sign-out: forgets the change and refuses the next ones, as the page is about to leave. */
  close(): void;
}
