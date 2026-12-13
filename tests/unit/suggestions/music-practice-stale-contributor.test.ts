import { describe, expect, it } from "vitest";

import { musicPracticeStaleContributor } from "@/application/suggestions/contributors/music-practice-stale-contributor";
import type {
  MusicPracticeDjSetRow,
  MusicPracticeLogRow,
  MusicPracticePlanRow,
} from "@/application/suggestions/build-daily-suggestions";
import type { SuggestionKind } from "@/domain/activity-suggestion";
import fr from "@/i18n/fr.json";
import { CALENDAR_DAY, TZ, dateOnlyDaysAgo } from "./fixtures";

describe("musicPracticeStaleContributor", () => {
  const ctx = { calendarDay: CALENDAR_DAY, timeZone: TZ };

  it("returns empty when music practice ports are absent", async () => {
    const candidates = await musicPracticeStaleContributor.listStaleCandidates({} as never, ctx);
    expect(candidates).toEqual([]);
  });

  it("emits prepare_dj_set and practice_session, never a composition (022 FR-068)", async () => {
    const djSets: MusicPracticeDjSetRow[] = [
      {
        id: "22222222-2222-4222-8222-222222222202",
        title: "Set",
        status: "planned",
        deletedAt: null,
        plannedDate: dateOnlyDaysAgo(20),
        performedAt: null,
        statusUpdatedAt: dateOnlyDaysAgo(20) + "T10:00:00.000Z",
      },
    ];
    const plans: MusicPracticePlanRow[] = [
      {
        id: "33333333-3333-4333-8333-333333333303",
        instrument: "Piano",
        active: true,
        startedAt: dateOnlyDaysAgo(30),
        deletedAt: null,
      },
    ];
    const logs: MusicPracticeLogRow[] = [
      {
        id: "44444444-4444-4444-8444-444444444404",
        planId: plans[0]!.id,
        practicedAt: dateOnlyDaysAgo(10) + "T10:00:00.000Z",
        deletedAt: null,
      },
    ];

    const deps = {
      musicPractice: {
        // A port that still lists compositions is never read: the stall card speaks for them.
        listCompositions: async () => {
          throw new Error("compositions are not read for suggestions");
        },
        listDjSets: async () => djSets,
        listPracticePlans: async () => plans,
        listPracticeLogs: async () => logs,
      },
    };

    const candidates = await musicPracticeStaleContributor.listStaleCandidates(deps as never, ctx);
    const kinds = candidates.map((c) => c.kind);
    expect(kinds).not.toContain("advance_composition");
    expect(kinds).toContain("prepare_dj_set");
    expect(kinds).toContain("practice_session");
  });

  it("keeps advance_composition in the kind union and its copy, for stored snapshots", () => {
    // Type-checked: a snapshot stored before 022 may still hold this kind.
    const retired: SuggestionKind = "advance_composition";
    expect((fr as Record<string, string>)[`suggestions.kind.${retired}`]).toBe(
      "Avancer la composition",
    );
  });
});
