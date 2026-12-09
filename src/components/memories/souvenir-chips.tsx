import { Heart, MapPin, X } from "lucide-react";

import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import { domainTint } from "@/components/list-type-visual";
import { chipClasses } from "@/components/ui/chip-styles";
import type { BookMood } from "@/domain/item-book";
import { t } from "@/i18n";
import { linkTitle, linkVisual, moodLabel } from "./souvenir-format";

/** Mood as an aube pill (016 ui-routes, Ce jour-là chips): good news, not a control. */
export function MoodPill({ mood }: { mood: BookMood }) {
  return (
    <span
      className="inline-flex items-center rounded-full bg-aube px-2 py-0.5 text-xs font-semibold text-sur-aube"
      data-testid="souvenir-mood"
    >
      {moodLabel(mood)}
    </span>
  );
}

/** Free-text place (017 will turn it into a Lieu link; people and places use plume). */
export function PlaceChip({ place }: { place: string }) {
  return (
    <span
      className={chipClasses()}
      style={{ backgroundColor: "color-mix(in srgb, var(--plume) 14%, transparent)" }}
      data-testid="souvenir-place"
    >
      <MapPin className="size-3.5 shrink-0 text-sourdine" strokeWidth={2} aria-hidden />
      {place}
    </span>
  );
}

export function FavouriteMark() {
  return (
    <span className="inline-flex items-center text-aube-vif" data-testid="souvenir-favourite">
      <Heart className="size-4 fill-current" strokeWidth={2} aria-hidden />
      <span className="sr-only">{t("memories.field.favourite")}</span>
    </span>
  );
}

/**
 * A link target as a small entity chip: domain icon on the domain tint, the title, and the
 * kind for screen readers (never colour alone). Dangling targets read « Élément supprimé ».
 */
export function LinkChip({
  resolved,
  onRemove,
}: {
  resolved: ResolvedSouvenirLink;
  /** Shows a 44px remove button (forms); passive label otherwise. */
  onRemove?: () => void;
}) {
  const title = linkTitle(resolved);
  const visual = resolved.state === "present" ? linkVisual(resolved.targetType) : null;
  const Icon = visual?.icon;
  return (
    <span
      className={chipClasses(onRemove ? "pr-0" : "")}
      style={{
        backgroundColor: visual ? domainTint(visual.domain) : "var(--brume)",
      }}
      data-testid="souvenir-link-chip"
      data-state={resolved.state}
    >
      {Icon ? <Icon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden /> : null}
      {visual ? <span className="sr-only">{`${visual.kindLabel} : `}</span> : null}
      <span className={resolved.state === "missing" ? "text-sourdine" : ""}>{title}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("memories.links.remove").replace("{title}", title)}
          className="-my-3 inline-flex size-11 items-center justify-center rounded-full text-sourdine hover:text-encre"
        >
          <X className="size-4" strokeWidth={2} aria-hidden />
        </button>
      ) : null}
    </span>
  );
}
