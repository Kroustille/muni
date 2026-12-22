import { readTyped, sameText, storedText, textFingerprint, type TextRules } from "./text-rules";
import { EditTargetGoneError, type AppliedEdit, type FieldRef, type UndoPlan } from "./types";
import { mergeUndo } from "./undo-plan";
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
  /** A second call returns the first one's result, unless the field was kept open: it retries. */
  leave(): Promise<LeaveOutcome>;
  /** « Rétablir ». */
  revert(): void;
  /**
   * What « Annuler » would put back if the page went now, before the save said it. Null when the
   * words change nothing, or can't be saved.
   */
  undoIfGone(): UndoPlan | null;
};

/** Each opening keeps its own copy. */
let sessions = 0;

/** One text being edited, from the touch that opens it until it is left (028). */
export function createTextSession(deps: {
  ref: FieldRef;
  stored: string;
  rules: TextRules;
  /** « Reprendre »: the words found again, already counted as typed. */
  resumed?: string;
  unfinished: UnfinishedTexts;
  save(value: string | null): Promise<AppliedEdit | null>;
}): TextSession {
  const { ref, rules, unfinished } = deps;
  sessions += 1;
  const session = sessions;
  let text = deps.stored;
  let touched = false;
  /** The last stored text known here. */
  let latest = deps.stored;
  /** The stored text the words being typed started from: a checkpoint moves it. */
  let base = deps.stored;
  /** What « Annuler » and « Rétablir » bring back: the text from before the typing. */
  let previous = deps.stored;
  /** What was saved since the opening, null while nothing was. */
  let undo: UndoPlan | null = null;
  let elsewhere = false;
  let saving: Promise<unknown> | null = null;
  let leaving: Promise<LeaveOutcome> | null = null;
  let left = false;
  /** The last way out kept these words in the field. */
  let refused = false;

  const keep = (options?: { refused: true }) =>
    unfinished.keep(ref, text, textFingerprint(base), { ...options, session });

  /** The copy goes only once the save has finished, and never with words typed meanwhile. */
  function settle(typed: string): void {
    if (text === typed) unfinished.forget(ref, { text: typed, session });
    else keep();
  }

  async function save(value: string | null): Promise<void> {
    const typed = text;
    const applied = await deps.save(value);
    if (applied === null) {
      // Another tab or a sync wrote these very words: they are the stored text from now on.
      if (undo === null) previous = value ?? "";
    } else {
      const replaced =
        applied.before[ref.field] === undefined ? base : storedText(applied.before[ref.field]);
      if (sameText(replaced, base, rules)) {
        undo = undo === null ? applied.undo : mergeUndo(undo, applied.undo);
      } else {
        // Another version came in between: it is the one to bring back (FR-023).
        undo = applied.undo;
        previous = replaced;
        elsewhere = true;
      }
    }
    base = value ?? "";
    latest = base;
    settle(typed);
  }

  /** At once when nothing is being saved: a page that closes has no time to wait. */
  async function afterSaving<T>(task: () => Promise<T>): Promise<T> {
    while (saving !== null) await saving;
    const run = task();
    const done = run.then(
      () => undefined,
      () => undefined,
    );
    saving = done;
    void done.then(() => {
      if (saving === done) saving = null;
    });
    return run;
  }

  const kept = (
    reason: "too_long" | "failed" | "gone",
    error?: unknown,
  ): LeaveOutcome & { kind: "kept" } => {
    refused = true;
    keep({ refused: true });
    unfinished.flush();
    return error === undefined ? { kind: "kept", reason } : { kind: "kept", reason, error };
  };

  /** Emptied and required: the text from before the typing, even if a checkpoint saved another. */
  async function restore(): Promise<LeaveOutcome> {
    if (undo === null) {
      text = latest;
    } else {
      const typed = text;
      text = previous;
      try {
        await save(previous);
      } catch (error) {
        text = typed;
        return kept(error instanceof EditTargetGoneError ? "gone" : "failed", error);
      }
    }
    touched = false;
    unfinished.forget(ref, { session });
    return { kind: "restored" };
  }

  async function runLeave(): Promise<LeaveOutcome> {
    if (!touched || (undo === null && sameText(text, base, rules))) {
      if (touched) unfinished.forget(ref, { session });
      return { kind: "unchanged" };
    }
    const verdict = readTyped(text, rules);
    if (verdict.kind === "blank") return restore();
    if (verdict.kind === "too_long") return kept("too_long");
    const typed = text;
    try {
      // Also after a checkpoint saved these very words: a sync may have replaced them since.
      await save(verdict.value);
    } catch (error) {
      return kept(error instanceof EditTargetGoneError ? "gone" : "failed", error);
    }
    // A key pressed while it was saving, before the field folds: those words are saved too.
    if (text !== typed) return runLeave();
    if (undo === null || sameText(previous, verdict.value ?? "", rules)) {
      return { kind: "unchanged" };
    }
    return { kind: "saved", value: verdict.value, undo, elsewhere };
  }

  async function runCheckpoint(): Promise<void> {
    if (!touched || sameText(text, base, rules)) return;
    const verdict = readTyped(text, rules);
    if (verdict.kind !== "ok") return;
    try {
      await save(verdict.value);
    } catch {
      // The copy stays, and leaving the field tries again and says it.
    }
  }

  if (deps.resumed !== undefined) {
    text = deps.resumed;
    touched = true;
    keep();
    unfinished.flush();
  }

  return {
    get text() {
      return text;
    },
    get touched() {
      return touched;
    },
    type(next) {
      if (next === text) return;
      text = next;
      touched = true;
      refused = false;
      // Left, but not folded yet: the page going away saves these words too.
      if (left) leaving = null;
      left = false;
      keep();
    },
    follow(stored) {
      latest = stored;
      if (touched) return;
      text = stored;
      base = stored;
      previous = stored;
    },
    checkpoint() {
      if (touched) unfinished.flush();
      if (leaving !== null) return leaving.then(() => undefined);
      return afterSaving(runCheckpoint);
    },
    leave() {
      // At once, even when a save is running: the page may be going.
      if (touched) unfinished.flush();
      if (leaving !== null) return leaving;
      const run = afterSaving(runLeave).then((outcome) => {
        // Still open: the next way out is a new one.
        if (outcome.kind === "kept") leaving = null;
        else left = true;
        return outcome;
      });
      leaving = run;
      return run;
    },
    revert() {
      if (undo === null && saving === null) {
        text = latest;
        base = latest;
        previous = latest;
        touched = false;
        unfinished.forget(ref, { session });
        return;
      }
      // A checkpoint wrote, or is writing: leaving puts the previous text back.
      text = previous;
      keep();
    },
    undoIfGone() {
      const verdict = readTyped(text, rules);
      if (!touched || refused || verdict.kind !== "ok") return null;
      const typed = verdict.value ?? "";
      // Read back from the device before the save told it here: not another version.
      const elsewhereNow = !sameText(latest, base, rules) && !sameText(latest, typed, rules);
      const replaced = elsewhereNow ? latest : previous;
      if (sameText(replaced, typed, rules)) return null;
      if (undo !== null && !elsewhereNow) return undo;
      const value = replaced === "" ? null : replaced;
      return [{ kind: "fields", owner: ref.owner, values: { [ref.field]: value } }];
    },
  };
}
