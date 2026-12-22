import {
  recoverUnfinishedTexts,
  type RecoveredText,
} from "@/application/direct-edit/recover-unfinished";
import type { FieldRef } from "@/application/direct-edit/types";
import type { UnfinishedText } from "@/application/ports/unfinished-text-store";
import { getDirectEdits, getUnfinishedTexts } from "@/composition/client";

let recovery: Promise<RecoveredText[]> | null = null;

/**
 * The words left by a crash go to their fields, once per launch (028 FR-027), whoever asks first.
 * Never rejects: what isn't saved stays on the device, and its page offers it.
 */
export function recoverOnce(): Promise<RecoveredText[]> {
  recovery ??= getDirectEdits()
    .then((edits) => recoverUnfinishedTexts({ unfinished: getUnfinishedTexts(), edits }))
    .then(
      ({ saved }) => saved,
      () => [],
    );
  return recovery;
}

/** The last text saved by the recovery, given once: its « Annuler » must not come back later. */
export async function takeLastRecovered(): Promise<RecoveredText | undefined> {
  return (await recoverOnce()).splice(0).at(-1);
}

/** The words found for one field, the last typed first. */
export function foundFor(
  { owner, field }: FieldRef,
  copies: readonly UnfinishedText[],
): UnfinishedText[] {
  return copies
    .filter(
      (copy) =>
        copy.owner.kind === owner.kind &&
        copy.owner.id === owner.id &&
        copy.field === field &&
        copy.text.trim() !== "",
    )
    .sort((a, b) => b.at - a.at);
}

/** Those of `found` still on the device. */
export function stillThere(
  found: readonly UnfinishedText[],
  copies: readonly UnfinishedText[],
): UnfinishedText[] {
  return found.filter((copy) =>
    copies.some(
      (other) => other.tab === copy.tab && other.at === copy.at && other.text === copy.text,
    ),
  );
}
