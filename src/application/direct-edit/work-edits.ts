import type { Item, ItemStatus } from "@/domain/item";

import type { DirectEdits } from "./direct-edits";
import type { FieldEdit, UndoPlan } from "./types";

export type ItemFieldEdit = Extract<FieldEdit, { owner: { kind: "item" } }>;

/** 028: what a book's or a film's page writes, by the rules of the form it replaces (SC-010). */

/** The status and what goes with it: page and finish day. `today` is the owner's calendar day. */
export function statusEdit(id: string, status: ItemStatus, today: string): ItemFieldEdit {
  throw new Error(`statusEdit: ${id} ${status} ${today}`);
}

/** « Prêté à » someone since a day (`YYYY-MM-DD`). */
export function loanEdit(id: string, personId: string, since: string): ItemFieldEdit {
  throw new Error(`loanEdit: ${id} ${personId} ${since}`);
}

/** « Marquer comme rendu ». */
export function loanReturnEdit(id: string): ItemFieldEdit {
  throw new Error(`loanReturnEdit: ${id}`);
}

/** « Conseillé par »; null takes the name away. */
export function recommenderEdit(id: string, personId: string | null): ItemFieldEdit {
  throw new Error(`recommenderEdit: ${id} ${personId}`);
}

/** Série and tome, as typed. An empty name clears both. */
export function seriesEdit(
  id: string,
  name: string,
  position: string,
): ItemFieldEdit | { error: "number" } {
  throw new Error(`seriesEdit: ${id} ${name} ${position}`);
}

/** Saga and ordre, as typed. An empty name clears both. */
export function sagaEdit(
  id: string,
  name: string,
  order: string,
): ItemFieldEdit | { error: "number" } {
  throw new Error(`sagaEdit: ${id} ${name} ${order}`);
}

/** Links two books as editions of one work; the plan covers every book it wrote. */
export async function linkEditions(
  edits: DirectEdits,
  books: readonly Item[],
  id: string,
  targetId: string,
  newWorkId: string,
): Promise<UndoPlan> {
  void edits;
  throw new Error(`linkEditions: ${books.length} ${id} ${targetId} ${newWorkId}`);
}

/** Takes a book out of its editions; an empty plan when it had none to leave. */
export async function unlinkEdition(
  edits: DirectEdits,
  books: readonly Item[],
  id: string,
): Promise<UndoPlan> {
  void edits;
  throw new Error(`unlinkEdition: ${books.length} ${id}`);
}
