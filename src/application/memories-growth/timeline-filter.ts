import { RECAP_DOMAIN_IDS, type RecapDomainId } from "@/domain/recap";
import type { TimelineEntry } from "./timeline";

/**
 * The Fil de vie's filter (015 US2, 027 FR-022): what each chip keeps, and how the choice saved on
 * a device reads. Pure, shared by the chips, the period's summary and the thread.
 */

/** What the timeline shows. `domains` are récap domains; `ideas` are the free ones realised. */
export type TimelineFilter = {
  souvenirs: boolean;
  achievements: boolean;
  goals: boolean;
  ideas: boolean;
  domains: RecapDomainId[];
};

export const ALL_TIMELINE_FILTER: TimelineFilter = {
  souvenirs: true,
  achievements: true,
  goals: true,
  ideas: true,
  domains: [...RECAP_DOMAIN_IDS],
};

const NOTHING: TimelineFilter = {
  souvenirs: false,
  achievements: false,
  goals: false,
  ideas: false,
  domains: [],
};

/** One chip of the filter row (after « Tout »). */
export type TimelineChip = "souvenirs" | "achievements" | "ideas" | RecapDomainId;

/** The chips shown, in their order. « Idées » keeps the free ones; a project's go with « Code ». */
export const TIMELINE_CHIPS: readonly TimelineChip[] = [
  "souvenirs",
  "achievements",
  "ideas",
  ...RECAP_DOMAIN_IDS,
];

/** True when the filter shows everything (the « Tout » chip). */
export function isAllTimelineFilter(filter: TimelineFilter): boolean {
  return (
    filter.souvenirs &&
    filter.achievements &&
    filter.goals &&
    filter.ideas &&
    RECAP_DOMAIN_IDS.every((id) => filter.domains.includes(id))
  );
}

/** `RECAP_DOMAIN_IDS` as earlier versions stored it with every domain chosen. */
const EARLIER_FULL_DOMAIN_LISTS: readonly (readonly RecapDomainId[])[] = [
  ["book", "movie", "music_track", "recipe", "fitness", "plants"],
];

function sameDomains(a: readonly RecapDomainId[], b: readonly RecapDomainId[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

/** Validates a stored filter; anything unusable falls back to « Tout ». */
export function parseTimelineFilter(value: unknown): TimelineFilter {
  if (typeof value !== "object" || value === null) return ALL_TIMELINE_FILTER;
  const raw = value as Record<string, unknown>;
  const flag = (key: string): boolean | null =>
    typeof raw[key] === "boolean" ? (raw[key] as boolean) : null;
  const [souvenirs, achievements, goals] = [flag("souvenirs"), flag("achievements"), flag("goals")];
  if (
    souvenirs === null ||
    achievements === null ||
    goals === null ||
    !Array.isArray(raw.domains)
  ) {
    return ALL_TIMELINE_FILTER;
  }
  const stored = raw.domains as unknown[];
  const chosen = RECAP_DOMAIN_IDS.filter((id) => stored.includes(id));
  // Every domain of an earlier version: the domains added since are in too (020 « Code »).
  const domains = EARLIER_FULL_DOMAIN_LISTS.some((list) => sameDomains(list, chosen))
    ? [...RECAP_DOMAIN_IDS]
    : chosen;
  // Saved before 027, without `ideas`: they are in only when everything else is.
  const rest = { souvenirs, achievements, goals, domains };
  return { ...rest, ideas: flag("ideas") ?? isAllTimelineFilter({ ...rest, ideas: true }) };
}

/** Whether the thread shows `entry` under `filter`. */
export function timelineEntryMatches(entry: TimelineEntry, filter: TimelineFilter): boolean {
  switch (entry.kind) {
    case "souvenir":
      return filter.souvenirs;
    case "achievement":
      return filter.achievements;
    case "goal_completed":
      return filter.goals;
    case "domain":
      return filter.domains.includes(entry.achievement.domainId);
    case "reading":
      return filter.domains.includes("book");
    case "idea_realized":
      return entry.project === null ? filter.ideas : filter.domains.includes("code");
  }
}

function hasChip(filter: TimelineFilter, chip: TimelineChip): boolean {
  if (chip === "souvenirs" || chip === "achievements" || chip === "ideas") return filter[chip];
  return filter.domains.includes(chip);
}

function withChip(filter: TimelineFilter, chip: TimelineChip, on: boolean): TimelineFilter {
  if (chip === "souvenirs" || chip === "achievements" || chip === "ideas") {
    return { ...filter, [chip]: on };
  }
  const domains = RECAP_DOMAIN_IDS.filter((id) => (id === chip ? on : filter.domains.includes(id)));
  return { ...filter, domains };
}

/** Whether `chip` shows as selected; under « Tout » no single chip is. */
export function isTimelineChipSelected(filter: TimelineFilter, chip: TimelineChip): boolean {
  return !isAllTimelineFilter(filter) && hasChip(filter, chip);
}

/**
 * Tapping a chip: from « Tout » it shows only that chip; otherwise it adds or removes it.
 * Removing the last one, or selecting every chip, comes back to « Tout ». Goals have no chip:
 * they show under « Tout » only.
 */
export function toggleTimelineChip(filter: TimelineFilter, chip: TimelineChip): TimelineFilter {
  const base = isAllTimelineFilter(filter) ? NOTHING : { ...filter, goals: false };
  const next = withChip(base, chip, !hasChip(base, chip));
  const chosen = TIMELINE_CHIPS.filter((shown) => hasChip(next, shown)).length;
  return chosen === 0 || chosen === TIMELINE_CHIPS.length ? ALL_TIMELINE_FILTER : next;
}

/** Whether `chip` is the only thing shown. */
export function isOnlyChip(filter: TimelineFilter, chip: TimelineChip): boolean {
  if (filter.goals || !hasChip(filter, chip)) return false;
  const { souvenirs, achievements, ideas, domains } = filter;
  return [souvenirs, achievements, ideas].filter(Boolean).length + domains.length === 1;
}

/** Shows `chip` alone, or everything again when it already is (the summary's buttons). */
export function onlyChip(filter: TimelineFilter, chip: TimelineChip): TimelineFilter {
  return isOnlyChip(filter, chip) ? ALL_TIMELINE_FILTER : withChip(NOTHING, chip, true);
}
