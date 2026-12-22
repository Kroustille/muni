import type { TextRules } from "./text-rules";
import type { AppliedEdit, FieldRef, UndoPlan } from "./types";
import type { UnfinishedTexts } from "./unfinished-texts";

export type LeaveOutcome =
  | { kind: "unchanged" }
  /** `elsewhere`: the value replaced isn't the one the typing started from. */
  | { kind: "saved"; value: string | null; undo: UndoPlan; elsewhere: boolean }
  /** Required and emptied: the stored text is back. */
  | { kind: "restored" }
  /** The field stays open with its message. */
  | { kind: "kept"; reason: "too_long" | "failed" | "gone"; error?: unknown };

export type TextSession = {
  readonly text: string;
  readonly touched: boolean;
  type(next: string): void;
  /** The stored value changed: shown when nothing was typed, ignored otherwise (FR-026). */
  follow(stored: string): void;
  /** Background: saves, stays open. */
  checkpoint(): Promise<void>;
  /** A second call returns the first one's result. */
  leave(): Promise<LeaveOutcome>;
  /** « Rétablir ». */
  revert(): void;
};

/** Stub (T2803), implemented by T2805. */
export function createTextSession(_deps: {
  ref: FieldRef;
  stored: string;
  rules: TextRules;
  /** « Reprendre »: the words found again, already counted as typed. */
  resumed?: string;
  unfinished: UnfinishedTexts;
  save(value: string | null): Promise<AppliedEdit | null>;
}): TextSession {
  throw new Error("not implemented");
}
