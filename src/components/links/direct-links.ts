import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import { mergeUndo } from "@/application/direct-edit/undo-plan";
import type { LinkCandidate } from "@/application/links/link-search";
import type { EntityRef, LinkedEntry, LinkedGroup } from "@/application/links/link-view";
import { diffSelection, toSouvenirLink } from "@/application/links/souvenir-link-actions";
import type { CodeProject, CodeProjectLink } from "@/domain/code-project";
import type { ItemEntityLink } from "@/domain/entity-link";
import type { Item, ItemPatch } from "@/domain/item";
import type { Souvenir } from "@/domain/souvenir";

import { linkedCandidates, projectSideOf } from "./linked-candidates";

/** « Liés » on a page edited in place (028 FR-019): plain links only, each saved on its owner. */

const keyOf = (ref: EntityRef): string => `${ref.kind}:${ref.id}`;

type Link = { kind: string; id: string };
const withLink = <L extends Link>(links: readonly L[], link: L, linked: boolean): L[] => {
  const others = links.filter((other) => other.kind !== link.kind || other.id !== link.id);
  if (!linked) return others;
  return others.length === links.length ? [...links, link] : [...links];
};

const isNamed = (ref: EntityRef): ref is { kind: "person" | "place"; id: string } =>
  ref.kind === "person" || ref.kind === "place";

/** A person or a place the item links by itself; « T'a conseillé » and « Prêté à » are not. */
export const isPlainLink = (entry: LinkedEntry): boolean =>
  entry.direction === "outgoing" && isNamed(entry.ref) && (entry.role ?? "linked") === "linked";

/**
 * « Liés » without who recommended the item or borrowed it: the header and « Rangement » name them,
 * a deleted one included. Only someone this device doesn't know stays, since those lines are blank.
 */
export function withoutRoles(groups: readonly LinkedGroup[]): LinkedGroup[] {
  const hasOwnLine = ({ direction, role, summary }: LinkedEntry) =>
    direction === "outgoing" && (role ?? "linked") !== "linked" && summary !== null;
  return groups
    .map((group) => ({ ...group, entries: group.entries.filter((entry) => !hasOwnLine(entry)) }))
    .filter(({ entries }) => entries.length > 0);
}

/** What the picker starts with, and who it never offers: those a role already names. */
export function pickable(
  target: EntityRef,
  groups: readonly LinkedGroup[],
): { selection: LinkCandidate[]; named: EntityRef[] } {
  const side = projectSideOf(target);
  const plain = groups.map((group) => ({ ...group, entries: group.entries.filter(isPlainLink) }));
  const selection = [
    ...linkedCandidates(groups, "souvenir", "incoming"),
    // The project owns these links: a gone item stays until removed here.
    ...(side ? linkedCandidates(groups, side.kind, side.direction, side.kind === "item") : []),
    ...linkedCandidates(plain, "person", "outgoing", true),
    ...linkedCandidates(plain, "place", "outgoing", true),
  ];
  const linked = new Set(selection.map(({ ref }) => keyOf(ref)));
  const named = groups
    .flatMap((group) => group.entries)
    .filter((entry) => entry.direction === "outgoing" && isNamed(entry.ref))
    .map((entry) => entry.ref)
    .filter((ref) => !linked.has(keyOf(ref)));
  return { selection, named };
}

/** From a person's or a place's page (017): linked simply, or let go of with every role held there. */
function itemHolding(entity: ItemEntityLink, linked: boolean): (current: Item) => ItemPatch {
  return ({ links, recommendedByPersonId, loanedToPersonId }) => {
    const { id } = entity;
    const recommends = entity.kind === "person" && recommendedByPersonId === id;
    const borrows = entity.kind === "person" && loanedToPersonId === id;
    if (linked && (recommends || borrows)) return {};
    const next = withLink<ItemEntityLink>(links ?? [], entity, linked);
    return {
      links: next.length === 0 ? null : next,
      ...(recommends ? { recommendedByPersonId: null } : {}),
      ...(borrows ? { loanedToPersonId: null, loanedAt: null } : {}),
    };
  };
}

/** Links `ref` to `target`, or no longer: written on whichever of the two holds the link. */
export function linkEdit(target: EntityRef, ref: EntityRef, linked: boolean): FieldEdit {
  if (ref.kind === "souvenir") {
    const link = isNamed(target) ? target : toSouvenirLink(target);
    if (link === null) throw new Error(`souvenirs cannot link to ${target.kind}`);
    return {
      owner: { kind: "souvenir", id: ref.id },
      change: ({ links }: Souvenir) => ({ links: withLink(links, link, linked) }),
    };
  }
  if (target.kind === "item" && isNamed(ref)) {
    return {
      owner: { kind: "item", id: target.id },
      change({ links }: Item) {
        const next = withLink<ItemEntityLink>(links ?? [], { kind: ref.kind, id: ref.id }, linked);
        return { links: next.length === 0 ? null : next };
      },
    };
  }
  if (isNamed(target) && ref.kind === "item") {
    const entity = { kind: target.kind, id: target.id };
    return { owner: { kind: "item", id: ref.id }, change: itemHolding(entity, linked) };
  }
  const [project, item] = target.kind === "code_project" ? [target, ref] : [ref, target];
  if (project.kind !== "code_project" || item.kind !== "item")
    throw new Error(`${target.kind} cannot link to ${ref.kind}`);
  return {
    owner: { kind: "code_project", id: project.id },
    change: ({ links }: CodeProject) => ({
      links: withLink<CodeProjectLink>(links, { kind: "item", id: item.id }, linked),
    }),
  };
}

export type DirectLinkPicks = {
  /** The sheet opens on this selection. */
  opened(selection: readonly LinkCandidate[]): void;
  pick(selection: readonly LinkCandidate[], created: LinkCandidate | null): Promise<void>;
  /** The sheet closed: one toast for all of it, none when the links are as they were. */
  closed(): void;
};

/**
 * What one opening of the picker changes (028 FR-015): each pick is saved at once, and undone with
 * the others, whichever things hold the links. Kept out of React, as on a souvenir's page: the
 * sheet closes before it renders again.
 */
export function createDirectLinkPicks(deps: {
  target: EntityRef;
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan): void;
}): DirectLinkPicks {
  let first: readonly LinkCandidate[] = [];
  let last: readonly LinkCandidate[] = [];
  let undo: UndoPlan = [];
  let createdSomeone = false;
  const change = (from: readonly LinkCandidate[], to: readonly LinkCandidate[]) => {
    const refs = new Map([...from, ...to].map(({ ref }) => [keyOf(ref), ref]));
    const { added, removed } = diffSelection(
      from.map(({ ref }) => keyOf(ref)),
      to.map(({ ref }) => keyOf(ref)),
    );
    return [
      ...added.map((key) => ({ ref: refs.get(key)!, linked: true })),
      ...removed.map((key) => ({ ref: refs.get(key)!, linked: false })),
    ];
  };
  return {
    opened(selection) {
      first = selection;
      last = selection;
      undo = [];
      createdSomeone = false;
    },
    async pick(selection, created) {
      // « Annuler » takes away who this sheet created, unless something else holds them; even when
      // the link itself can't be saved.
      if (created !== null && isNamed(created.ref)) {
        const { kind, id } = created.ref;
        undo = mergeUndo(undo, [{ kind: "remove_if_unused", entity: kind, id }]);
        createdSomeone = true;
      }
      for (const { ref, linked } of change(last, selection))
        undo = mergeUndo(undo, (await deps.apply(linkEdit(deps.target, ref, linked))) ?? []);
      last = selection;
    },
    closed() {
      if (undo.length === 0) return;
      if (change(first, last).length === 0 && !createdSomeone) return;
      deps.show(undo);
    },
  };
}
