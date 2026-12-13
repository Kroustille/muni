import { describe, expect, it } from "vitest";

import { musicPracticeRecapContributor } from "@/application/recap/contributors/music-practice-contributor";
import { weekActivityKind, WEEK_ACTIVITY_KINDS } from "@/application/today/week-sentence";
import { timelineEntryMeta, timelineEntryVisual } from "@/components/memories/timeline-format";
import { recapLineSubtitle } from "@/components/recap/recap-line-subtitle";
import type { CompositionSessionRecapRow } from "@/domain/music-practice/recap-types";
import type { RecapAchievement } from "@/domain/recap";
import { emptyMusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import { createRecapTestDeps } from "./recap-fixtures";

/** 022 FR-075, FR-077, FR-078: session lines in the récap, Ta semaine, goals and the Fil de vie. */

const RANGE = { startDate: "2026-11-01", endDate: "2026-11-30", timeZone: "Europe/Paris" };
const NUIT = "aaaaaaaa-0000-4000-8000-000000000001";

const rows: CompositionSessionRecapRow[] = [
  {
    id: "s1",
    compositionId: NUIT,
    compositionTitle: "Nuit claire",
    date: "2026-11-12",
    startedAt: "2026-11-12T19:05:00.000Z",
    durationMinutes: 85,
    stage: "arrangement",
  },
  {
    id: "s2",
    compositionId: NUIT,
    compositionTitle: "Nuit claire",
    date: "2026-11-03",
    startedAt: null,
    durationMinutes: null,
    stage: null,
  },
  {
    id: "s3",
    compositionId: NUIT,
    compositionTitle: "Nuit claire",
    date: "2026-10-30",
    startedAt: null,
    durationMinutes: 30,
    stage: "development",
  },
];

async function lines(): Promise<RecapAchievement[]> {
  const deps = createRecapTestDeps({
    musicPractice: {
      ...emptyMusicPracticeRecapRepository,
      listCompositionSessions: async () => rows,
    },
  });
  return musicPracticeRecapContributor.collectAchievements(deps, RANGE);
}

describe("composition session lines (FR-075)", () => {
  it("one Musique line per session in the period, titled with the composition, linking to it", async () => {
    const found = await lines();
    expect(found).toHaveLength(2);
    expect(found[0]).toMatchObject({
      domainId: "music_track",
      occurredOn: "2026-11-12",
      sortInstant: "2026-11-12T19:05:00.000Z",
      title: "Nuit claire",
      musicLineKind: "composition_session",
      sourceCompositionId: NUIT,
      sourceCompositionSessionId: "s1",
      compositionSession: { stage: "arrangement", durationMinutes: 85 },
      deepLinkHref: `/music-practice/compositions/${NUIT}`,
    });
    expect(found[1]?.sortInstant).toBe("2026-11-03T12:00:00.000Z");
  });

  it("reads « Séance de composition · Arrangement · 1 h 25 » then the date", async () => {
    const [timed, note] = await lines();
    expect(recapLineSubtitle(timed!, false, "2026-12-05")).toBe(
      "Séance de composition · Arrangement · 1 h 25 · 12 nov.",
    );
    expect(recapLineSubtitle(note!, false, "2026-12-05")).toBe("Séance de composition · 3 nov.");
  });

  it("is labelled in the Fil de vie, with the stage and duration as meta", async () => {
    const [timed] = await lines();
    const entry = {
      kind: "domain" as const,
      occurredOn: timed!.occurredOn,
      sortInstant: timed!.sortInstant,
      item: null,
      achievement: timed!,
    };
    expect(timelineEntryVisual(entry).label).toBe("Séance de composition");
    expect(timelineEntryMeta(entry)).toBe("Arrangement · 1 h 25");
  });
});

describe("Ta semaine (FR-077)", () => {
  const line = (kind: RecapAchievement["musicLineKind"]): RecapAchievement => ({
    domainId: "music_track",
    occurredOn: "2026-11-04",
    sortInstant: "2026-11-04T12:00:00.000Z",
    title: "Nuit claire",
    musicLineKind: kind,
  });

  it("counts sessions as their own part, right after « compositions terminées »", () => {
    expect(weekActivityKind(line("composition_session"))).toBe("compositionSession");
    const order = [...WEEK_ACTIVITY_KINDS];
    expect(order.indexOf("compositionSession")).toBe(order.indexOf("composition") + 1);
  });
});
