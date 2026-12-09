import type { SouvenirLink, SouvenirLinkKind } from "@/domain/memories-growth-shared";
import type { EntityRef } from "./link-view";

/**
 * Write side of Liés for 015 souvenir links (« Relier à… », « Créer un souvenir »). Links are
 * stored on the souvenir, so these go through the 015 souvenir use cases (T1521): the
 * composition root adapts them to this port. Until it does, the UI hides both actions.
 */
export type SouvenirLinkActions = {
  /** Adds `link` to the souvenir's links (no-op when already present). */
  linkSouvenir(souvenirId: string, link: SouvenirLink): Promise<void>;
  /** Removes `link` from the souvenir's links (no-op when absent). */
  unlinkSouvenir(souvenirId: string, link: SouvenirLink): Promise<void>;
  /** Creates a souvenir already linked to `links`; returns its id. */
  createLinkedSouvenir(input: {
    title: string;
    occurredOn: string;
    links: SouvenirLink[];
  }): Promise<{ id: string }>;
};

const SOUVENIR_TARGET_KINDS: readonly string[] = [
  "item",
  "fitness_workout",
  "plant",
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
