import { MapPin, User, type LucideIcon } from "lucide-react";

import type {
  ResolvedSouvenirLink,
  SouvenirLinkTargetType,
} from "@/application/memories-growth/souvenir-links";
import type { SouvenirErrorCode } from "@/application/memories-growth/souvenir-use-cases";
import { FEATURE_VISUAL, LIST_TYPE_VISUAL, type DomainId } from "@/components/list-type-visual";
import type { BookMood } from "@/domain/item-book";
import type { SouvenirLink } from "@/domain/souvenir";
import { t, type MessageKey } from "@/i18n";
import { formatRelativeDayFr, formatWeekdayDateFr } from "@/i18n/format";

/** Upper-cases the first letter of a French label (« hier » → « Hier »). */
export function capitalize(label: string): string {
  return label.charAt(0).toLocaleUpperCase("fr-FR") + label.slice(1);
}

/** Card surtitle: « aujourd'hui », « hier », « 8 nov. », « 8 nov. 2024 ». */
export function souvenirCardDate(occurredOn: string, today: string): string {
  return capitalize(formatRelativeDayFr(occurredOn, today));
}

/** Detail surtitle: « Dimanche 8 novembre », with the year when it is not this year. */
export function souvenirDetailDate(occurredOn: string, today: string): string {
  const label = capitalize(formatWeekdayDateFr(occurredOn));
  return occurredOn.slice(0, 4) === today.slice(0, 4)
    ? label
    : `${label} ${occurredOn.slice(0, 4)}`;
}

export function moodLabel(mood: BookMood): string {
  return t(`books.mood.${mood}` as MessageKey);
}

const ERROR_MESSAGE: Record<SouvenirErrorCode, MessageKey> = {
  title_required: "validation.titleRequired",
  title_too_long: "memories.error.titleTooLong",
  invalid_date: "memories.error.invalidDate",
  future_date: "memories.error.futureDate",
  body_too_long: "memories.error.bodyTooLong",
  place_too_long: "memories.error.placeTooLong",
  too_many_links: "memories.error.tooManyLinks",
  invalid_link: "memories.error.invalidLink",
  not_found: "memories.detail.notFound",
};

export function souvenirErrorMessage(code: SouvenirErrorCode): string {
  return t(ERROR_MESSAGE[code]);
}

export type LinkVisual = { domain: DomainId; icon: LucideIcon; kindLabel: string };

const ITEM_TYPE_LABEL: Record<
  Exclude<
    SouvenirLinkTargetType,
    "fitness_workout" | "plant" | "code_project" | "person" | "place"
  >,
  MessageKey
> = {
  book: "type.book",
  movie: "type.movie",
  recipe: "type.recipe",
  music_artist: "type.music_artist",
  music_track: "type.music_track",
  idea: "type.idea",
};

/** Domain colour, icon and kind label of a link target. */
export function linkVisual(targetType: SouvenirLinkTargetType): LinkVisual {
  if (targetType === "fitness_workout") {
    return {
      domain: "fitness",
      icon: FEATURE_VISUAL.fitness.icon,
      kindLabel: t("memories.links.kind.fitness_workout"),
    };
  }
  if (targetType === "plant") {
    return {
      domain: "plants",
      icon: FEATURE_VISUAL.plants.icon,
      kindLabel: t("memories.links.kind.plant"),
    };
  }
  if (targetType === "code_project") {
    return {
      domain: "code",
      icon: FEATURE_VISUAL.code.icon,
      kindLabel: t("memories.links.kind.code_project"),
    };
  }
  if (targetType === "person" || targetType === "place") {
    return {
      domain: "people",
      icon: targetType === "person" ? User : MapPin,
      kindLabel: t(
        targetType === "person" ? "memories.links.kind.person" : "memories.links.kind.place",
      ),
    };
  }
  const visual = LIST_TYPE_VISUAL[targetType];
  return { domain: visual.domain, icon: visual.icon, kindLabel: t(ITEM_TYPE_LABEL[targetType]) };
}

/** Screen that shows a link target (people and places: the survivor of a merge, 017). */
export function linkHref(link: SouvenirLink, targetId: string = link.id): string {
  if (link.kind === "fitness_workout") return `/fitness/workout/${link.id}`;
  if (link.kind === "plant") return `/plants/${link.id}`;
  if (link.kind === "code_project") return `/projects/${link.id}`;
  if (link.kind === "person") return `/people/${targetId}`;
  if (link.kind === "place") return `/places/${targetId}`;
  return `/items/${link.id}`;
}

/**
 * Display title of a resolved link: « Élément supprimé » when the target is gone, « Camille ·
 * supprimé » for a deleted person or place (017 FR-017).
 */
export function linkTitle(resolved: ResolvedSouvenirLink): string {
  if (resolved.state !== "present") return t("memories.links.missing");
  return resolved.deleted ? t("links.deleted").replace("{name}", resolved.title) : resolved.title;
}

export const linkKey = (link: SouvenirLink): string => `${link.kind}:${link.id}`;

/** Chips a card shows before « +2 » (017 ui-routes: people and places add up quickly). */
export const CARD_CHIPS_MAX = 3;

export function cardChips<T>(rows: readonly T[]): { shown: T[]; more: number } {
  return {
    shown: rows.slice(0, CARD_CHIPS_MAX),
    more: Math.max(0, rows.length - CARD_CHIPS_MAX),
  };
}
