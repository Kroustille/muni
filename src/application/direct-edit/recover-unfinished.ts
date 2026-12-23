import type { UnfinishedText } from "@/application/ports/unfinished-text-store";

import type { DirectEdits } from "./direct-edits";
import { rowAsRead } from "./row-as-read";
import { readTyped, sameText, storedText, textFingerprint, textRulesOf } from "./text-rules";
import type { AppliedEdit, FieldEdit, FieldRef, UndoPlan } from "./types";
import type { UnfinishedTexts } from "./unfinished-texts";

export type RecoveredText = { ref: FieldRef; undo: UndoPlan };

/** Writes `value`, unless the field moved since the typing started. */
function editFrom(copy: UnfinishedText, value: string | null): FieldEdit {
  const change = (current: object): Record<string, unknown> => {
    const shown = rowAsRead(copy.owner.kind, current) as Record<string, unknown>;
    const stored = storedText(shown[copy.field]);
    return textFingerprint(stored) === copy.from ? { [copy.field]: value } : {};
  };
  return { owner: copy.owner, change } as FieldEdit;
}

/**
 * After a crash or a kill (028 US4): the words of closed tabs go to their field when it still
 * holds the text they started from. Otherwise the field keeps what it has and its page offers
 * them. A copy goes only when its words are in the field, or when it holds none.
 */
export async function recoverUnfinishedTexts(deps: {
  unfinished: UnfinishedTexts;
  edits: Pick<DirectEdits, "apply" | "textOf">;
}): Promise<{
  /** The last typed at the end. */
  saved: RecoveredText[];
  offered: UnfinishedText[];
}> {
  const { unfinished, edits } = deps;
  const saved: RecoveredText[] = [];
  const offered: UnfinishedText[] = [];

  async function recover(copy: UnfinishedText): Promise<"saved" | "held" | "offered"> {
    const { owner, field } = copy;
    const rules = textRulesOf(owner.kind, field);
    const stored = await edits.textOf({ owner, field });
    if (rules === undefined || stored === null || stored.state === "deleted") return "offered";
    if (sameText(stored.text, copy.text, rules)) return "held";
    const verdict = readTyped(copy.text, rules);
    if (verdict.kind !== "ok" || copy.refused) return "offered";
    if (textFingerprint(stored.text) !== copy.from) return "offered";
    const applied: AppliedEdit | null = await edits.apply(editFrom(copy, verdict.value));
    if (applied !== null) {
      saved.push({ ref: { owner, field }, undo: applied.undo });
      return "saved";
    }
    const now = await edits.textOf({ owner, field });
    return now !== null && sameText(now.text, copy.text, rules) ? "held" : "offered";
  }

  // The newest first: of two copies of one field, it is the one to save.
  const copies = (await unfinished.leftovers()).sort((a, b) => b.at - a.at);
  for (const copy of copies) {
    // A refusal or a failure keeps the words, for the page to offer.
    const outcome = await recover(copy).catch(() => "offered" as const);
    // An emptied text that can't be saved holds no words to offer.
    if (outcome === "offered" && copy.text.trim() !== "") offered.push(copy);
    else unfinished.drop(copy);
  }
  return { saved: saved.reverse(), offered };
}
