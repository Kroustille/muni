import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import { mergeUndo } from "@/application/direct-edit/undo-plan";
import type { LinkCandidate } from "@/application/links/link-search";
import type { SouvenirPatch } from "@/application/memories-growth/souvenir-use-cases";
import type { Souvenir, SouvenirLink } from "@/domain/souvenir";

import { linkKey } from "./souvenir-format";

/** `change` may run twice: a pure function. */
export function souvenirEdit(
  id: string,
  change: (current: Souvenir) => SouvenirPatch,
): Extract<FieldEdit, { owner: { kind: "souvenir" } }> {
  return { owner: { kind: "souvenir", id }, change };
}

export type LinkChange = (current: readonly SouvenirLink[]) => SouvenirLink[];

export type LinkPicks = {
  pick(change: LinkChange, created?: LinkCandidate | null): Promise<void>;
  /** The sheet closed: one toast for all of it, none when the links are as they were. */
  closed(): void;
};

type Picked = { undo: UndoPlan; before: readonly SouvenirLink[]; after: readonly SouvenirLink[] };

const sameLinks = (a: readonly SouvenirLink[], b: readonly SouvenirLink[]): boolean =>
  a.map(linkKey).join() === b.map(linkKey).join();

/**
 * What one opening of a picker changes on a souvenir (028 FR-015): each pick is saved at once, and
 * undone with the others. Kept out of React: the sheet closes before it renders again.
 */
export function createLinkPicks(deps: {
  souvenirId: string;
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan, message: string): void;
  say(before: readonly SouvenirLink[], after: readonly SouvenirLink[]): string;
}): LinkPicks {
  let picked: Picked | null = null;
  return {
    async pick(change, created = null) {
      let before: readonly SouvenirLink[] = [];
      let after: readonly SouvenirLink[] = [];
      const undo = await deps.apply(
        souvenirEdit(deps.souvenirId, (current) => {
          before = current.links;
          const links = change(current.links);
          after = links;
          return { links };
        }),
      );
      // « Annuler » takes away who this sheet created, unless something else holds them.
      const creation: UndoPlan =
        created !== null && (created.ref.kind === "person" || created.ref.kind === "place")
          ? [{ kind: "remove_if_unused", entity: created.ref.kind, id: created.ref.id }]
          : [];
      picked = {
        undo: mergeUndo(picked?.undo ?? [], [...(undo ?? []), ...creation]),
        before: picked?.before ?? before,
        after,
      };
    },
    closed() {
      const all = picked;
      picked = null;
      if (all === null) return;
      const createdSomeone = all.undo.some((step) => step.kind === "remove_if_unused");
      if (sameLinks(all.before, all.after) && !createdSomeone) return;
      deps.show(all.undo, deps.say(all.before, all.after));
    },
  };
}
