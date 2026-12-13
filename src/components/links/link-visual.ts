import { MapPin, Sprout, User, type LucideIcon } from "lucide-react";
import type { EntityRef, LinkedKind, LinkedSummary } from "@/application/links/link-view";
import {
  FEATURE_VISUAL,
  LIST_TYPE_VISUAL,
  domainColor,
  domainTint,
} from "@/components/list-type-visual";
import type { MessageKey } from "@/i18n";

/** Detail route of a linked entity (016 ui-routes: Liés rows open their detail). */
export function hrefForRef(ref: EntityRef): string {
  switch (ref.kind) {
    case "souvenir":
      return `/souvenirs/${ref.id}`;
    case "item":
      return `/items/${ref.id}`;
    case "fitness_workout":
      return `/fitness/workout/${ref.id}`;
    case "plant":
      return `/plants/${ref.id}`;
    case "code_project":
      return `/projects/${ref.id}`;
    case "person":
      return `/people/${ref.id}`;
    case "place":
      return `/places/${ref.id}`;
    case "achievement":
      return `/progression/realisations/${ref.id}`;
  }
}

export type LinkTileVisual = { icon: LucideIcon; color: string; tint: string };

const PLUME: Pick<LinkTileVisual, "color" | "tint"> = {
  color: "var(--plume)",
  tint: "var(--plume-pale)",
};

/** Icon tile of a Liés row: the domain icon and colour (people and places use plume, 017). */
export function linkTileVisual(kind: LinkedKind, summary: LinkedSummary | null): LinkTileVisual {
  switch (kind) {
    case "souvenir":
      return tile(FEATURE_VISUAL.souvenirs.domain, FEATURE_VISUAL.souvenirs.icon);
    case "item": {
      const visual = LIST_TYPE_VISUAL[summary?.itemType ?? "book"];
      return tile(visual.domain, visual.icon);
    }
    case "fitness_workout":
      return tile(FEATURE_VISUAL.fitness.domain, FEATURE_VISUAL.fitness.icon);
    case "plant":
      return tile(FEATURE_VISUAL.plants.domain, FEATURE_VISUAL.plants.icon);
    case "code_project":
      return tile(FEATURE_VISUAL.code.domain, FEATURE_VISUAL.code.icon);
    case "person":
      return { icon: User, ...PLUME };
    case "place":
      return { icon: MapPin, ...PLUME };
    case "achievement":
      return tile(FEATURE_VISUAL.souvenirs.domain, Sprout);
  }
}

function tile(domain: Parameters<typeof domainColor>[0], icon: LucideIcon): LinkTileVisual {
  return { icon, color: domainColor(domain), tint: domainTint(domain, 16) };
}

/** Heading of a Liés group and label of a LinkPicker kind. */
export const LINKED_KIND_LABEL: Record<LinkedKind, MessageKey> = {
  souvenir: "links.filter.souvenir",
  item: "nav.library",
  fitness_workout: "links.filter.fitness_workout",
  plant: "links.filter.plant",
  code_project: "links.filter.code_project",
  person: "links.filter.person",
  place: "links.filter.place",
  achievement: "links.filter.achievement",
};
