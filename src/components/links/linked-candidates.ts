import type { LinkCandidate } from "@/application/links/link-search";
import type {
  EntityRef,
  LinkedEntry,
  LinkedGroup,
  LinkedKind,
} from "@/application/links/link-view";
import { t } from "@/i18n";

/**
 * 020: a project owns its links to items, picked from the project (items) or from the item
 * (projects). The other side of the picker, beside souvenirs, for `target`.
 */
export function projectSideOf(
  target: EntityRef,
): { kind: LinkedKind; direction: LinkedEntry["direction"] } | null {
  if (target.kind === "item") return { kind: "code_project", direction: "incoming" };
  if (target.kind === "code_project") return { kind: "item", direction: "outgoing" };
  return null;
}

export function linkedCandidates(
  groups: readonly LinkedGroup[],
  kind: LinkedKind,
  direction: LinkedEntry["direction"],
  /** Keep links whose target is gone, as « Élément supprimé » chips the user can remove. */
  withMissing = false,
): LinkCandidate[] {
  return groups
    .filter((group) => group.kind === kind)
    .flatMap((group) => group.entries)
    .filter((entry) => entry.direction === direction && (withMissing || entry.summary !== null))
    .map((entry) => ({
      ref: entry.ref,
      summary: entry.summary ?? {
        title: t("links.missing"),
        date: null,
        excerpt: null,
        itemType: null,
      },
    }));
}
