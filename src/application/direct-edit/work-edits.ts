import type { Item, ItemPatch, ItemStatus } from "@/domain/item";
import { finishDatePatch, isFinished, type FinishDateChoice } from "@/domain/item-finish";

import { loanReturnPatch } from "../books/book-pause-lending";
import { collectWorkLinkPatches, patchForWorkUnlink } from "../books/work-grouping";
import { statusChangePatch } from "../lists/list-view";
import type { DirectEdits } from "./direct-edits";
import type { FieldEdit, UndoPlan } from "./types";
import { mergeUndo } from "./undo-plan";

/**
 * What a book's or a film's page writes (028), by the rules of the form it replaces: the same
 * gesture stores the same row (SC-010).
 */

export type ItemFieldEdit = Extract<FieldEdit, { owner: { kind: "item" } }>;

/** `change` may run twice: a pure function. */
export const itemEdit = (id: string, change: (current: Item) => ItemPatch): ItemFieldEdit => ({
  owner: { kind: "item", id },
  change,
});

/**
 * The status and what goes with it: page and finish day. `today` is the owner's calendar day.
 * The status it already has changes nothing: a book read in 2019 is not read again today.
 */
export function statusEdit(id: string, status: ItemStatus, today: string): ItemFieldEdit {
  return itemEdit(id, (current) =>
    current.status === status ? {} : statusChangePatch(current, status, today).patch,
  );
}

/**
 * « Terminé quand ? » answered. Nothing once the status has left Lu / Vu: a day typed, then
 * « En cours » touched, must not leave a finish day on a book being read.
 */
export function finishDateEdit(id: string, choice: FinishDateChoice, today: string): ItemFieldEdit {
  return itemEdit(id, (current) =>
    isFinished(current) && (current.type === "book" || current.type === "movie")
      ? finishDatePatch(current.type, choice, today)
      : {},
  );
}

/** « Prêté à » someone since a day (`YYYY-MM-DD`). */
export function loanEdit(id: string, personId: string, since: string): ItemFieldEdit {
  return itemEdit(id, () => ({ loanedToPersonId: personId, loanedTo: null, loanedAt: since }));
}

/** « Marquer comme rendu ». */
export function loanReturnEdit(id: string): ItemFieldEdit {
  return itemEdit(id, loanReturnPatch);
}

/** « Conseillé par »; null takes the name away. The text from before people goes either way. */
export function recommenderEdit(id: string, personId: string | null): ItemFieldEdit {
  return itemEdit(id, () => ({ recommendedByPersonId: personId, recommendedBy: null }));
}

type Ranked = { name: string | null; rank: number | null };

/** A name and its number as typed. No number without a name: an empty name clears both. */
function readRanked(name: string, rank: string, accepts: (rank: number) => boolean): Ranked | null {
  const named = name.trim();
  if (named === "") return { name: null, rank: null };
  const typed = rank.trim();
  if (typed === "") return { name: named, rank: null };
  const value = Number(typed);
  return accepts(value) ? { name: named, rank: value } : null;
}

/** Série and tome, as typed (« 1.5 » is a tome). */
export function seriesEdit(
  id: string,
  name: string,
  position: string,
): ItemFieldEdit | { error: "number" } {
  const read = readRanked(name, position, Number.isFinite);
  if (read === null) return { error: "number" };
  return itemEdit(id, () => ({ seriesName: read.name, seriesPosition: read.rank }));
}

/** Saga and ordre, as typed. An order is a whole number. */
export function sagaEdit(
  id: string,
  name: string,
  order: string,
): ItemFieldEdit | { error: "number" } {
  const read = readRanked(name, order, Number.isSafeInteger);
  if (read === null) return { error: "number" };
  return itemEdit(id, () => ({ franchiseName: read.name, franchiseOrder: read.rank }));
}

/**
 * Links two books as editions of one work, their other editions included. `books`: the library as
 * it is now. The plan covers every book it wrote; a failure on the way leaves none written.
 */
export async function linkEditions(
  edits: DirectEdits,
  books: readonly Item[],
  id: string,
  targetId: string,
  newWorkId: string,
): Promise<UndoPlan> {
  const live = books.filter((book) => book.deletedAt === null);
  let undo: UndoPlan = [];
  try {
    for (const { id: bookId, patch } of collectWorkLinkPatches(live, id, targetId, newWorkId)) {
      const applied = await edits.apply(itemEdit(bookId, () => patch));
      if (applied !== null) undo = mergeUndo(undo, applied.undo);
    }
  } catch (error) {
    await edits.undo(undo);
    throw error;
  }
  return undo;
}

/** Takes a book out of its editions. An empty plan when it has none, or when a catalogue says so. */
export async function unlinkEdition(
  edits: DirectEdits,
  books: readonly Item[],
  id: string,
): Promise<UndoPlan> {
  const book = books.find((entry) => entry.id === id);
  if (book?.type !== "book") return [];
  const patch = patchForWorkUnlink([...books], book as Item & { type: "book" });
  if (patch === null) return [];
  return (await edits.apply(itemEdit(id, () => patch)))?.undo ?? [];
}
