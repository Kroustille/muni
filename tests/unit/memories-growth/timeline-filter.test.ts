import { describe, expect, it } from "vitest";

import type { TimelineEntry } from "@/application/memories-growth/timeline";
import {
  ALL_TIMELINE_FILTER,
  isAllTimelineFilter,
  isOnlyChip,
  isTimelineChipSelected,
  onlyChip,
  parseTimelineFilter,
  timelineEntryMatches,
  TIMELINE_CHIPS,
  toggleTimelineChip,
  type TimelineChip,
  type TimelineFilter,
} from "@/application/memories-growth/timeline-filter";
import { RECAP_DOMAIN_IDS, type RecapDomainId } from "@/domain/recap";

/** 027 T2705 (FR-022): what the Fil de vie's chips keep, and how a saved filter reads. */

const NOTHING: TimelineFilter = {
  souvenirs: false,
  achievements: false,
  goals: false,
  ideas: false,
  domains: [],
};
const only = (filter: Partial<TimelineFilter>): TimelineFilter => ({ ...NOTHING, ...filter });
const EVERY_CHIP: readonly TimelineChip[] = [
  "souvenirs",
  "achievements",
  "ideas",
  ...RECAP_DOMAIN_IDS,
];

describe("timelineEntryMatches", () => {
  const day = { occurredOn: "2026-12-01", title: "Titre" };
  const sortInstant = "2026-12-01T12:00:00.000Z";
  const domainEntry = (domainId: RecapDomainId): TimelineEntry => ({
    ...day,
    kind: "domain",
    sortInstant,
    item: null,
    achievement: { ...day, domainId, sortInstant },
  });
  const idea = { ...day, kind: "idea_realized", sortInstant, ideaId: "i1" } as const;
  const entries: Record<string, TimelineEntry> = {
    souvenir: {
      ...day,
      kind: "souvenir",
      souvenirId: "s1",
      favourite: false,
      mood: null,
      body: null,
      place: null,
      links: [],
      createdAt: sortInstant,
    },
    achievement: { ...day, kind: "achievement", achievementId: "a1" },
    goal: { ...day, kind: "goal_completed", goalId: "g1" },
    reading: { ...day, kind: "reading", bookId: "b1", page: 12 },
    freeIdea: { ...idea, project: null },
    projectIdea: { ...idea, project: { id: "p1", name: "Muni" } },
    ...Object.fromEntries(RECAP_DOMAIN_IDS.map((id) => [id, domainEntry(id)])),
  };
  const kept = (filter: TimelineFilter) =>
    Object.keys(entries).filter((name) => timelineEntryMatches(entries[name]!, filter));

  it("keeps everything under « Tout », nothing with every source off", () => {
    expect(kept(ALL_TIMELINE_FILTER)).toEqual(Object.keys(entries));
    expect(kept(NOTHING)).toEqual([]);
  });

  it("files each kind under its chip: reading under « Livres », a project's idea under « Code »", () => {
    expect(
      Object.fromEntries(EVERY_CHIP.map((chip) => [chip, kept(onlyChip(NOTHING, chip))])),
    ).toEqual({
      souvenirs: ["souvenir"],
      achievements: ["achievement"],
      ideas: ["freeIdea"],
      book: ["reading", "book"],
      movie: ["movie"],
      music_track: ["music_track"],
      recipe: ["recipe"],
      fitness: ["fitness"],
      plants: ["plants"],
      code: ["projectIdea", "code"],
    });
    expect(kept(only({ goals: true }))).toEqual(["goal"]);
  });
});

describe("a saved filter", () => {
  const everythingElse = {
    souvenirs: true,
    achievements: true,
    goals: true,
    domains: [...RECAP_DOMAIN_IDS],
  };
  const before020 = ["book", "movie", "music_track", "recipe", "fitness", "plants"];

  it("reads as « Tout » when everything was on before 027, or before 020", () => {
    expect(parseTimelineFilter(everythingElse)).toEqual(ALL_TIMELINE_FILTER);
    expect(parseTimelineFilter({ ...everythingElse, domains: before020 })).toEqual(
      ALL_TIMELINE_FILTER,
    );
    expect(isAllTimelineFilter(parseTimelineFilter(everythingElse))).toBe(true);
  });

  it("leaves the ideas out of a partial one", () => {
    const { souvenirs, achievements } = everythingElse;
    expect(
      parseTimelineFilter({
        souvenirs,
        achievements,
        goals: false,
        domains: ["plants", "book", "x"],
      }),
    ).toEqual({
      souvenirs: true,
      achievements: true,
      goals: false,
      ideas: false,
      domains: ["book", "plants"],
    });
    // Every domain of before 020, but not the souvenirs: « Code » is in, the ideas are not.
    expect(
      parseTimelineFilter({ ...everythingElse, souvenirs: false, domains: before020 }),
    ).toEqual({ ...everythingElse, souvenirs: false, ideas: false });
  });

  it("keeps the ideas as they were chosen since 027", () => {
    expect(parseTimelineFilter({ ...everythingElse, ideas: false }).ideas).toBe(false);
    expect(parseTimelineFilter(only({ ideas: true }))).toEqual(only({ ideas: true }));
    expect(parseTimelineFilter(ALL_TIMELINE_FILTER)).toEqual(ALL_TIMELINE_FILTER);
  });

  it("reads as « Tout » when it makes no sense", () => {
    for (const garbage of [
      undefined,
      null,
      "tout",
      {},
      { souvenirs: "yes", domains: [] },
      { souvenirs: true, achievements: true, goals: true },
    ]) {
      expect(parseTimelineFilter(garbage)).toBe(ALL_TIMELINE_FILTER);
    }
    expect(parseTimelineFilter({ ...everythingElse, ideas: "yes" })).toEqual(ALL_TIMELINE_FILTER);
  });
});

describe("the chips", () => {
  it("starts from « Tout » with no single chip selected", () => {
    // « Idées » joins them with the page (T2732).
    expect(TIMELINE_CHIPS).toEqual(["souvenirs", "achievements", ...RECAP_DOMAIN_IDS]);
    for (const chip of EVERY_CHIP) {
      expect(isTimelineChipSelected(ALL_TIMELINE_FILTER, chip)).toBe(false);
    }
  });

  it("narrows to one chip, then adds and removes others", () => {
    const souvenirsOnly = toggleTimelineChip(ALL_TIMELINE_FILTER, "souvenirs");
    expect(souvenirsOnly).toEqual(only({ souvenirs: true }));
    expect(isTimelineChipSelected(souvenirsOnly, "souvenirs")).toBe(true);

    const withBooks = toggleTimelineChip(souvenirsOnly, "book");
    expect(withBooks).toEqual(only({ souvenirs: true, domains: ["book"] }));
    expect(toggleTimelineChip(withBooks, "souvenirs")).toEqual(only({ domains: ["book"] }));
    expect(toggleTimelineChip(withBooks, "ideas")).toEqual({ ...withBooks, ideas: true });
  });

  it("has a « Réalisations » chip of its own (015 US5)", () => {
    const achievementsOnly = toggleTimelineChip(ALL_TIMELINE_FILTER, "achievements");
    expect(achievementsOnly).toEqual(only({ achievements: true }));
    expect(isTimelineChipSelected(achievementsOnly, "achievements")).toBe(true);
    expect(isTimelineChipSelected(achievementsOnly, "souvenirs")).toBe(false);

    const withSouvenirs = toggleTimelineChip(achievementsOnly, "souvenirs");
    expect(withSouvenirs).toEqual(only({ souvenirs: true, achievements: true }));
    expect(toggleTimelineChip(withSouvenirs, "achievements")).toEqual(only({ souvenirs: true }));
    expect(toggleTimelineChip(achievementsOnly, "achievements")).toBe(ALL_TIMELINE_FILTER);
  });

  it("comes back to « Tout » when the last chip is removed or every chip shown is on", () => {
    const booksOnly = toggleTimelineChip(ALL_TIMELINE_FILTER, "book");
    expect(toggleTimelineChip(booksOnly, "book")).toBe(ALL_TIMELINE_FILTER);

    let filter = toggleTimelineChip(ALL_TIMELINE_FILTER, "souvenirs");
    for (const chip of TIMELINE_CHIPS.slice(1)) {
      expect(isAllTimelineFilter(filter)).toBe(false);
      filter = toggleTimelineChip(filter, chip);
    }
    expect(filter).toBe(ALL_TIMELINE_FILTER);
  });
});

describe("only one chip (US2)", () => {
  it.each(EVERY_CHIP)("« %s » alone, then « Tout » again on the second tap", (chip) => {
    const alone = onlyChip(ALL_TIMELINE_FILTER, chip);
    expect(EVERY_CHIP.filter((other) => isTimelineChipSelected(alone, other))).toEqual([chip]);
    expect(alone.goals).toBe(false);
    expect(EVERY_CHIP.filter((other) => isOnlyChip(alone, other))).toEqual([chip]);
    expect(onlyChip(alone, chip)).toBe(ALL_TIMELINE_FILTER);
  });

  it("replaces another chip, or several", () => {
    const movies = only({ domains: ["movie"] });
    expect(onlyChip(only({ souvenirs: true }), "movie")).toEqual(movies);
    // « Films » is one of two: the tap keeps it alone.
    const two = only({ souvenirs: true, domains: ["movie"] });
    expect(isOnlyChip(two, "movie")).toBe(false);
    expect(onlyChip(two, "movie")).toEqual(movies);
  });

  it("is never the case under « Tout », nor with the goals on", () => {
    expect(EVERY_CHIP.some((chip) => isOnlyChip(ALL_TIMELINE_FILTER, chip))).toBe(false);
    expect(isOnlyChip(only({ goals: true, souvenirs: true }), "souvenirs")).toBe(false);
  });
});
