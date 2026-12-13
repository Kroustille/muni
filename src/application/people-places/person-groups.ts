import type { LinkedEntry, LinkedGroup } from "@/application/links/link-view";

/**
 * Liés of a person or place page, grouped by what the link means (FR-011, FR-012):
 * « Souvenirs ensemble » / « Souvenirs ici », « T'a conseillé », « Prêtés », « Liés »,
 * « Réalisations » (and « Projets » once projects link people, 020 FR-030).
 */
export type EntityGroupId =
  "souvenir" | "recommended_by" | "loaned_to" | "linked" | "achievement" | "code_project";

export type EntityGroup = { id: EntityGroupId; entries: LinkedEntry[] };

const PERSON_ORDER: readonly EntityGroupId[] = [
  "souvenir",
  "recommended_by",
  "loaned_to",
  "linked",
  "achievement",
  "code_project",
];
const PLACE_ORDER: readonly EntityGroupId[] = ["souvenir", "linked", "achievement", "code_project"];

function groupOf(entry: LinkedEntry): EntityGroupId | null {
  switch (entry.ref.kind) {
    case "souvenir":
      return "souvenir";
    case "achievement":
      return "achievement";
    case "code_project":
      return "code_project";
    case "item":
      return entry.role ?? "linked";
    default:
      return null;
  }
}

function regroup(groups: readonly LinkedGroup[], order: readonly EntityGroupId[]): EntityGroup[] {
  const entries = groups.flatMap((group) => group.entries);
  return order
    .map((id) => ({ id, entries: entries.filter((entry) => groupOf(entry) === id) }))
    .filter((group) => group.entries.length > 0);
}

export const personGroups = (groups: readonly LinkedGroup[]): EntityGroup[] =>
  regroup(groups, PERSON_ORDER);

/** A place holds no role: its items are all « Liés ». */
export const placeGroups = (groups: readonly LinkedGroup[]): EntityGroup[] =>
  regroup(groups, PLACE_ORDER).filter(
    (group) => group.id !== "recommended_by" && group.id !== "loaned_to",
  );
