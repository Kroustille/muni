import { describe, expect, it } from "vitest";

import { ALL_TIMELINE_FILTER, type TimelineEntry } from "@/application/memories-growth/timeline";
import {
  isTimelineChipSelected,
  TIMELINE_CHIPS,
  toggleTimelineChip,
} from "@/components/memories/timeline-filter-logic";
import {
  timelineDayLabel,
  timelineEntryHref,
  timelineEntryMeta,
  timelineEntryVisual,
  timelineMonthLabel,
} from "@/components/memories/timeline-format";
import { updateItem } from "@/domain/item";
import type { RecapAchievement } from "@/domain/recap";
import { makeItem } from "../../helpers/item-repository.contract";

function domainEntry(
  achievement: Partial<RecapAchievement> & Pick<RecapAchievement, "domainId">,
  item: ReturnType<typeof makeItem> | null = null,
): Extract<TimelineEntry, { kind: "domain" }> {
  return {
    kind: "domain",
    occurredOn: "2026-11-04",
    sortInstant: "2026-11-04T12:00:00.000Z",
    item,
    achievement: {
      occurredOn: "2026-11-04",
      sortInstant: "2026-11-04T12:00:00.000Z",
      title: "Titre",
      ...achievement,
    },
  };
}

describe("timeline entry visuals", () => {
  it("names what happened, per domain", () => {
    const film = makeItem({ type: "movie", title: "Anatomie d'une chute" });
    const series = updateItem(makeItem({ type: "movie", title: "Dix pour cent" }), {
      mediaKind: "series",
    });
    const labels = [
      timelineEntryVisual(domainEntry({ domainId: "book" })),
      timelineEntryVisual(domainEntry({ domainId: "movie" }, film)),
      timelineEntryVisual(domainEntry({ domainId: "movie" }, series)),
      timelineEntryVisual(domainEntry({ domainId: "movie", subtitle: "S2E3" }, series)),
      timelineEntryVisual(domainEntry({ domainId: "music_track", musicLineKind: "listened" })),
      timelineEntryVisual(domainEntry({ domainId: "music_track", musicLineKind: "dj_performed" })),
      timelineEntryVisual(domainEntry({ domainId: "recipe" })),
      timelineEntryVisual(domainEntry({ domainId: "fitness" })),
      timelineEntryVisual(domainEntry({ domainId: "plants", subtitleKey: "plants.care.water" })),
      timelineEntryVisual(domainEntry({ domainId: "plants" })),
    ].map((visual) => [visual.domain, visual.label]);
    expect(labels).toEqual([
      ["book", "Livre terminé"],
      ["movie", "Film vu"],
      ["movie", "Série terminée"],
      ["movie", "Épisode vu"],
      ["music", "Morceau écouté"],
      ["music", "Set joué"],
      ["recipe", "Recette cuisinée"],
      ["fitness", "Séance terminée"],
      ["plants", "Arrosé"],
      ["plants", "Plantes"],
    ]);
  });

  it("labels souvenirs, réalisations and goals as moments", () => {
    const souvenir: TimelineEntry = {
      kind: "souvenir",
      occurredOn: "2026-11-08",
      souvenirId: "s1",
      title: "Concert",
      favourite: false,
      mood: null,
      body: null,
      place: null,
      links: [],
      createdAt: "2026-11-08T10:00:00.000Z",
    };
    expect(timelineEntryVisual(souvenir)).toMatchObject({ domain: "souvenirs", label: "Souvenir" });
    expect(
      timelineEntryVisual({ kind: "achievement", occurredOn: "", achievementId: "a", title: "" })
        .label,
    ).toBe("Réalisation");
    expect(
      timelineEntryVisual({ kind: "goal_completed", occurredOn: "", goalId: "g", title: "" }).label,
    ).toBe("Objectif atteint");
    expect(timelineEntryHref(souvenir)).toBe("/souvenirs/s1");
  });

  it("leads each entry to its source", () => {
    expect(timelineEntryHref(domainEntry({ domainId: "book", deepLinkHref: "/items/b1" }))).toBe(
      "/items/b1",
    );
    expect(timelineEntryHref(domainEntry({ domainId: "music_track" }))).toBeNull();
    expect(
      timelineEntryHref({ kind: "achievement", occurredOn: "", achievementId: "a", title: "" }),
    ).toBe("/progression/realisations/a");
    expect(
      timelineEntryHref({ kind: "goal_completed", occurredOn: "", goalId: "g", title: "" }),
    ).toBe("/progression/objectifs/g");
  });

  it("adds the creator and the episode as meta", () => {
    const book = updateItem(makeItem({ type: "book" }), { author: "Hervé Le Tellier" });
    const series = updateItem(makeItem({ type: "movie" }), { director: "Fanny Herrero" });
    expect(timelineEntryMeta(domainEntry({ domainId: "book" }, book))).toBe("Hervé Le Tellier");
    expect(timelineEntryMeta(domainEntry({ domainId: "movie", subtitle: "S2E3" }, series))).toBe(
      "S2E3 · Fanny Herrero",
    );
    expect(timelineEntryMeta(domainEntry({ domainId: "recipe" }))).toBeNull();
    expect(
      timelineEntryMeta(
        domainEntry({
          domainId: "music_track",
          musicLineKind: "dj_performed",
          subtitle: "Set joué",
        }),
      ),
    ).toBeNull();
  });
});

describe("timeline headings", () => {
  it("names days like a diary", () => {
    expect(timelineDayLabel("2026-12-09", "2026-12-09")).toBe("Aujourd'hui");
    expect(timelineDayLabel("2026-12-08", "2026-12-09")).toBe("Hier");
    expect(timelineDayLabel("2026-11-01", "2026-12-09")).toBe("Dimanche 1er novembre");
    expect(timelineDayLabel("2026-02-28", "2026-03-01")).toBe("Hier");
  });

  it("splits the month heading", () => {
    expect(timelineMonthLabel({ year: 2026, month: 11 })).toEqual({
      month: "Novembre",
      year: "2026",
    });
    expect(timelineMonthLabel({ year: 2025, month: 8 })).toEqual({ month: "Août", year: "2025" });
  });
});

describe("timeline filter chips", () => {
  it("starts from « Tout » with no single chip selected", () => {
    expect(TIMELINE_CHIPS).toEqual([
      "souvenirs",
      "achievements",
      "book",
      "movie",
      "music_track",
      "recipe",
      "fitness",
      "plants",
      "code",
    ]);
    expect(TIMELINE_CHIPS.some((chip) => isTimelineChipSelected(ALL_TIMELINE_FILTER, chip))).toBe(
      false,
    );
  });

  it("narrows to one chip, then adds and removes others", () => {
    const souvenirsOnly = toggleTimelineChip(ALL_TIMELINE_FILTER, "souvenirs");
    expect(souvenirsOnly).toEqual({
      souvenirs: true,
      achievements: false,
      goals: false,
      domains: [],
    });
    expect(isTimelineChipSelected(souvenirsOnly, "souvenirs")).toBe(true);

    const withBooks = toggleTimelineChip(souvenirsOnly, "book");
    expect(withBooks).toEqual({
      souvenirs: true,
      achievements: false,
      goals: false,
      domains: ["book"],
    });
    expect(toggleTimelineChip(withBooks, "souvenirs")).toEqual({
      souvenirs: false,
      achievements: false,
      goals: false,
      domains: ["book"],
    });
    expect(toggleTimelineChip(ALL_TIMELINE_FILTER, "plants").domains).toEqual(["plants"]);
  });

  it("has a « Réalisations » chip of its own (015 US5)", () => {
    const achievementsOnly = toggleTimelineChip(ALL_TIMELINE_FILTER, "achievements");
    expect(achievementsOnly).toEqual({
      souvenirs: false,
      achievements: true,
      goals: false,
      domains: [],
    });
    expect(isTimelineChipSelected(achievementsOnly, "achievements")).toBe(true);
    expect(isTimelineChipSelected(achievementsOnly, "souvenirs")).toBe(false);

    const withSouvenirs = toggleTimelineChip(achievementsOnly, "souvenirs");
    expect(withSouvenirs).toMatchObject({ souvenirs: true, achievements: true, domains: [] });
    expect(toggleTimelineChip(withSouvenirs, "achievements")).toEqual({
      souvenirs: true,
      achievements: false,
      goals: false,
      domains: [],
    });
    expect(toggleTimelineChip(achievementsOnly, "achievements")).toBe(ALL_TIMELINE_FILTER);
  });

  it("comes back to « Tout » when the last chip is removed or every chip is on", () => {
    const booksOnly = toggleTimelineChip(ALL_TIMELINE_FILTER, "book");
    expect(toggleTimelineChip(booksOnly, "book")).toBe(ALL_TIMELINE_FILTER);

    let filter = toggleTimelineChip(ALL_TIMELINE_FILTER, "souvenirs");
    for (const chip of TIMELINE_CHIPS.slice(1)) filter = toggleTimelineChip(filter, chip);
    expect(filter).toBe(ALL_TIMELINE_FILTER);
  });
});
