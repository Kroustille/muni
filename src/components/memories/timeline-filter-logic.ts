import {
  ALL_TIMELINE_FILTER,
  isAllTimelineFilter,
  type TimelineFilter,
} from "@/application/memories-growth/timeline";
import { RECAP_DOMAIN_IDS, type RecapDomainId } from "@/domain/recap";

/** One chip of the Fil de vie filter row (after « Tout »). */
export type TimelineChip = "souvenirs" | "achievements" | RecapDomainId;

export const TIMELINE_CHIPS: readonly TimelineChip[] = [
  "souvenirs",
  "achievements",
  ...RECAP_DOMAIN_IDS,
];

/** Whether `chip` shows as selected; under « Tout » no single chip is. */
export function isTimelineChipSelected(filter: TimelineFilter, chip: TimelineChip): boolean {
  if (isAllTimelineFilter(filter)) return false;
  if (chip === "souvenirs") return filter.souvenirs;
  if (chip === "achievements") return filter.achievements;
  return filter.domains.includes(chip);
}

/**
 * Tapping a chip: from « Tout » it shows only that chip; otherwise it adds or removes it.
 * Removing the last one, or selecting every chip, comes back to « Tout ». Objectifs are part of
 * « Tout » only until they get their own chip (015 US3).
 */
export function toggleTimelineChip(filter: TimelineFilter, chip: TimelineChip): TimelineFilter {
  const base: TimelineFilter = isAllTimelineFilter(filter)
    ? { souvenirs: false, achievements: false, goals: false, domains: [] }
    : { ...filter, goals: false };
  const selected = isAllTimelineFilter(filter) ? false : isTimelineChipSelected(filter, chip);
  const next: TimelineFilter =
    chip === "souvenirs"
      ? { ...base, souvenirs: !selected }
      : chip === "achievements"
        ? { ...base, achievements: !selected }
        : {
            ...base,
            domains: RECAP_DOMAIN_IDS.filter((id) =>
              id === chip ? !selected : base.domains.includes(id),
            ),
          };
  const everyChip =
    next.souvenirs && next.achievements && next.domains.length === RECAP_DOMAIN_IDS.length;
  const noChip = !next.souvenirs && !next.achievements && next.domains.length === 0;
  return everyChip || noChip ? ALL_TIMELINE_FILTER : next;
}
