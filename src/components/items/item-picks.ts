import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import { mergeUndo } from "@/application/direct-edit/undo-plan";
import type { ItemFieldEdit } from "@/application/direct-edit/work-edits";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";

export type ItemPicks = {
  /** Saves at once. `created`: the person this pick wrote, who goes with « Annuler ». */
  pick(edit: ItemFieldEdit, created?: string | null): Promise<void>;
  /** The sheet closed: one toast for all of it, none when the item is as it was. */
  closed(): Promise<void>;
};

type Picked = { undo: UndoPlan; before: Item | null; after: Item | null };

/**
 * What one opening of a sheet changes on an item (028 FR-015): each choice is saved at once, and
 * undone with the others. Kept out of React: the sheet closes before it renders again.
 */
export function createItemPicks(deps: {
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan, message: string): void;
  /** What the sheet writes, to tell whether it ends as it started. */
  fields: readonly (keyof Item)[];
  say(before: Item, after: Item): string;
}): ItemPicks {
  let picked: Picked | null = null;
  /** One write at a time, and the toast after the last one. */
  let writes: Promise<unknown> = Promise.resolve();

  const same = (a: Item, b: Item) =>
    deps.fields.every((field) => (a[field] ?? null) === (b[field] ?? null));

  const write = async (edit: ItemFieldEdit, created: string | null) => {
    const seen: { before: Item | null; after: Item | null } = { before: null, after: null };
    const watched: ItemFieldEdit = {
      ...edit,
      change(current) {
        const patch = edit.change(current);
        seen.before = current;
        seen.after = { ...current, ...patch } as Item;
        return patch;
      },
    };
    const undo = await deps.apply(watched);
    const creation: UndoPlan =
      created === null ? [] : [{ kind: "remove_if_unused", entity: "person", id: created }];
    picked = {
      undo: mergeUndo(picked?.undo ?? [], [...(undo ?? []), ...creation]),
      before: picked?.before ?? seen.before,
      after: seen.after,
    };
  };

  return {
    pick(edit, created = null) {
      const done = writes.then(() => write(edit, created));
      writes = done.catch(() => undefined);
      return done;
    },
    async closed() {
      // A page left with a day typed gives that day after its sheet has said it closed.
      await Promise.resolve();
      await writes;
      const all = picked;
      picked = null;
      if (all === null || all.before === null || all.after === null) return;
      const createdSomeone = all.undo.some(({ kind }) => kind === "remove_if_unused");
      if (same(all.before, all.after) && !createdSomeone) return;
      deps.show(all.undo, deps.say(all.before, all.after));
    },
  };
}

const named = (id: string | null, legacy: string | null): boolean =>
  id != null || (legacy ?? "").trim() !== "";

export const isLent = (item: Item): boolean => named(item.loanedToPersonId, item.loanedTo);
export const isRecommended = (item: Item): boolean =>
  named(item.recommendedByPersonId, item.recommendedBy);

/**
 * Who a sheet shows as set. The name from before people (017) has no id: "" is nobody of the
 * list, yet someone to take away.
 */
export const setPerson = (id: string | null, legacy: string | null): string | null =>
  id ?? (named(null, legacy) ? "" : null);

export const LOAN_FIELDS = ["loanedToPersonId", "loanedTo", "loanedAt"] as const;
export const RECOMMENDER_FIELDS = ["recommendedByPersonId", "recommendedBy"] as const;

export function loanMessage(before: Item, after: Item): string {
  if (!isLent(after)) return t("edit.removed.loan");
  return t(isLent(before) ? "edit.saved.loan" : "edit.added.loan");
}

export function recommenderMessage(before: Item, after: Item): string {
  if (!isRecommended(after)) return t("edit.removed.recommendedBy");
  return t(isRecommended(before) ? "edit.saved.recommendedBy" : "edit.added.recommendedBy");
}

/** From today, unless this person has it already: their day stays (017). */
export function loanSince(item: Item, personId: string, today: string): string {
  return item.loanedToPersonId === personId ? (item.loanedAt ?? today) : today;
}
