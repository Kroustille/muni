import { describe, expect, it, vi } from "vitest";

import { selectGentleNudges, type GentleNudge } from "@/application/today/gentle-nudges";
import { emptyMusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import { emptyPlantsRecapRepository } from "@/application/ports/plants-recap-repository";
import { createTodayUseCases, type TodayDeps } from "@/application/today/today-use-cases";
import type { MusicComposition } from "@/domain/music-composition";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import { InMemoryBookQuoteRepository } from "../../helpers/in-memory-book-quote-repository";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { InMemoryMovieQuoteRepository } from "../../helpers/in-memory-movie-quote-repository";
import { buildMusicComposition } from "../music-practice/fixtures";
import { InMemoryFitnessWorkoutRepository } from "../recap/recap-fixtures";

/** contracts/focus-and-stall-rules.md § Gentle-nudge cap (SC-009, unit part). */

describe("selectGentleNudges", () => {
  const cases: [GentleNudge[], GentleNudge[]][] = [
    [[], []],
    [["idea_resurfacing"], ["idea_resurfacing"]],
    [["composition_stall"], ["composition_stall"]],
    [["suggestion"], ["suggestion"]],
    [
      ["idea_resurfacing", "composition_stall"],
      ["idea_resurfacing", "composition_stall"],
    ],
    [
      ["idea_resurfacing", "suggestion"],
      ["idea_resurfacing", "suggestion"],
    ],
    [
      ["composition_stall", "suggestion"],
      ["composition_stall", "suggestion"],
    ],
    [
      ["suggestion", "composition_stall", "idea_resurfacing"],
      ["idea_resurfacing", "composition_stall"],
    ],
  ];

  it.each(cases)("%j → %j", (available, shown) => {
    expect(selectGentleNudges(new Set(available))).toEqual(shown);
  });
});

/** Friday 11 December 2026, 08:30 in Paris. */
const NOW = Date.parse("2026-12-11T07:30:00Z");
const D = "2026-12-11";
const OLD = `${Date.parse("2026-09-01T10:00:00Z")}-0-dev`;
const P = "0b6f5c1e-6d0a-4c7e-9c55-1a2b3c4d5e6f";

function resting(overrides: Partial<MusicComposition> = {}): MusicComposition {
  return buildMusicComposition({
    id: P,
    title: "Lumière basse",
    status: "in_progress",
    stage: "arrangement",
    nextObjective: "finir le pont",
    lastWorkedAt: "2026-11-10",
    fieldsUpdatedAt: { title: OLD, status: OLD, stage: OLD },
    ...overrides,
  });
}

function setup(compositions: MusicComposition[], sessions: CompositionSession[] = []) {
  const claimStallReminder = vi.fn(async () => undefined);
  const deps: TodayDeps = {
    items: new InMemoryItemRepository(),
    recap: {
      fitnessWorkouts: new InMemoryFitnessWorkoutRepository(),
      musicPractice: emptyMusicPracticeRecapRepository,
      plants: emptyPlantsRecapRepository,
    },
    bookQuotes: new InMemoryBookQuoteRepository(),
    movieQuotes: new InMemoryMovieQuoteRepository(),
    souvenirs: { list: async () => [] },
    now: () => NOW,
    compositions: {
      listCompositions: async () => compositions,
      listSessions: async () => sessions,
      claimStallReminder,
    },
  };
  return { useCases: createTodayUseCases(deps), claimStallReminder };
}

describe("Aujourd'hui stall card (022 US5)", () => {
  it("shows the resting composition and claims today once", async () => {
    const { useCases, claimStallReminder } = setup([resting()]);
    const snapshot = await useCases.load();
    expect(snapshot.compositionStall).toEqual({
      compositionId: P,
      title: "Lumière basse",
      stage: "arrangement",
      lastSessionDay: "2026-11-10",
      addedDay: "2026-09-01",
      nextObjective: "finir le pont",
    });
    expect(claimStallReminder).toHaveBeenCalledWith(P, D);
  });

  it("shows today's card again without a new claim", async () => {
    const { useCases, claimStallReminder } = setup([resting({ stallRemindedOn: D })]);
    expect((await useCases.load()).compositionStall?.compositionId).toBe(P);
    expect(claimStallReminder).not.toHaveBeenCalled();
  });

  it("keeps its nudge slot for the day once answered", async () => {
    const { useCases } = setup([resting({ stallRemindedOn: D, stallSnoozedUntil: "2027-01-10" })]);
    const snapshot = await useCases.load();
    expect(snapshot.compositionStall).toBeNull();
    expect(snapshot.compositionStallToday).toBe(true);
  });

  it("writes nothing and shows nothing when no composition rests", async () => {
    const { useCases, claimStallReminder } = setup([resting({ lastWorkedAt: "2026-12-01" })]);
    expect((await useCases.load()).compositionStall).toBeNull();
    expect(claimStallReminder).not.toHaveBeenCalled();
  });

  it("never names the focus composition", async () => {
    const { useCases } = setup([resting({ focusPinnedAt: "2026-12-10T08:00:00.000Z" })]);
    const snapshot = await useCases.load();
    expect(snapshot.compositionFocus?.compositionId).toBe(P);
    expect(snapshot.compositionStall).toBeNull();
  });

  it("still shows the card when the claim fails (it is written again next time)", async () => {
    const { useCases, claimStallReminder } = setup([resting()]);
    claimStallReminder.mockRejectedValueOnce(new Error("idb"));
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await useCases.load()).compositionStall?.compositionId).toBe(P);
    error.mockRestore();
  });
});
