import type { SouvenirLink, SouvenirLinkKind } from "@/domain/memories-growth-shared";
import type { EntityRef } from "./link-view";

/**
 * Write side of Liés for 015 souvenir links (« Relier à… »). Links are stored on the souvenir, so
 * these go through the 015 souvenir use cases (T1521), adapted by `souvenirLinkActionsFrom`.
 * Without an implementation the UI hides the actions.
 */
export type SouvenirLinkActions = {
  /** Adds `link` to the souvenir's links (no-op when already present). */
  linkSouvenir(souvenirId: string, link: SouvenirLink): Promise<void>;
  /** Removes `link` from the souvenir's links (no-op when absent). */
  unlinkSouvenir(souvenirId: string, link: SouvenirLink): Promise<void>;
};

/** The 015 souvenir use cases seen through this port (they dedupe and validate the links). */
export function souvenirLinkActionsFrom(useCases: {
  addSouvenirLink(id: string, link: SouvenirLink): Promise<unknown>;
  removeSouvenirLink(id: string, link: SouvenirLink): Promise<unknown>;
}): SouvenirLinkActions {
  return {
    linkSouvenir: async (souvenirId, link) => {
      await useCases.addSouvenirLink(souvenirId, link);
    },
    unlinkSouvenir: async (souvenirId, link) => {
      await useCases.removeSouvenirLink(souvenirId, link);
    },
  };
}

const SOUVENIR_TARGET_KINDS: readonly string[] = [
  "item",
  "fitness_workout",
  "plant",
  "code_project",
] satisfies readonly SouvenirLinkKind[];

/** The 015 link a souvenir stores for `ref`, or null when souvenirs cannot link to that kind. */
export function toSouvenirLink(ref: EntityRef): SouvenirLink | null {
  return SOUVENIR_TARGET_KINDS.includes(ref.kind)
    ? { kind: ref.kind as SouvenirLinkKind, id: ref.id }
    : null;
}

export function diffSelection(
  before: readonly string[],
  after: readonly string[],
): { added: string[]; removed: string[] } {
  const [was, now] = [new Set(before), new Set(after)];
  return {
    added: [...now].filter((id) => !was.has(id)),
    removed: [...was].filter((id) => !now.has(id)),
  };
}

/**
 * Applies a LinkPicker selection of souvenirs for `target` (an item, workout or plant): links the
 * newly chosen souvenirs and unlinks the ones the user removed.
 */
export async function applySouvenirSelection(
  actions: Pick<SouvenirLinkActions, "linkSouvenir" | "unlinkSouvenir">,
  target: EntityRef,
  before: readonly string[],
  after: readonly string[],
): Promise<void> {
  const link = toSouvenirLink(target);
  if (link === null) throw new Error(`souvenirs cannot link to ${target.kind}`);
  const { added, removed } = diffSelection(before, after);
  for (const id of added) await actions.linkSouvenir(id, link);
  for (const id of removed) await actions.unlinkSouvenir(id, link);
}

/**
 * What a live picker changed, to apply to a souvenir's links as they are now (028): a link that
 * came meanwhile stays, one that left doesn't come back.
 */
export function changeSouvenirLinks(
  before: readonly SouvenirLink[],
  after: readonly SouvenirLink[],
): (current: readonly SouvenirLink[]) => SouvenirLink[] {
  const key = (link: SouvenirLink) => `${link.kind}:${link.id}`;
  const { added, removed } = diffSelection(before.map(key), after.map(key));
  return (current) => [
    ...current.filter((link) => !removed.includes(key(link))),
    ...after.filter(
      (link) => added.includes(key(link)) && !current.some((other) => key(other) === key(link)),
    ),
  ];
}
