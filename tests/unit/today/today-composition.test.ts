import { describe, expect, it, vi } from "vitest";

import { compositionFocusCard } from "@/application/music-practice/composition-focus";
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

/** 022 US3: the focus composition on Aujourd'hui, read with the other blocks. */

/** Friday 11 December 2026, 18:30 in Paris. */
const NOW = Date.parse("2026-12-11T17:30:00Z");
const D = "2026-12-11";
const OLD = `${Date.parse("2026-10-01T10:00:00Z")}-0-dev`;
const A = "0b6f5c1e-6d0a-4c7e-9c55-1a2b3c4d5e6f";
const B = "1c7a6d2f-7e1b-4d8f-8d66-2b3c4d5e6f70";

function composition(overrides: Partial<MusicComposition> = {}): MusicComposition {
  return buildMusicComposition({
    id: A,
    title: "Nuit claire",
    status: "in_progress",
    stage: "arrangement",
    nextObjective: "caler les transitions",
    lastWorkedAt: "2026-12-09",
    fieldsUpdatedAt: { title: OLD, status: OLD, stage: OLD },
    ...overrides,
  });
}

function session(overrides: Partial<CompositionSession> = {}): CompositionSession {
  return {
    id: "5f4ffcbb-4362-450f-9bd4-104d1ce872a3",
    compositionId: A,
    date: "2026-12-09",
    startedAt: null,
    endedAt: null,
    durationMinutes: 60,
    objective: null,
    objectiveReached: null,
    stage: "arrangement",
    approach: null,
    note: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...overrides,
  };
}

function setup(compositions: MusicComposition[], sessions: CompositionSession[]) {
  const listCompositions = vi.fn(async () => compositions);
  const listSessions = vi.fn(async () => sessions);
  const recapCompositions = vi.fn(async () => []);
  const recapSessions = vi.fn(async () => []);
  const deps: TodayDeps = {
    items: new InMemoryItemRepository(),
    recap: {
      fitnessWorkouts: new InMemoryFitnessWorkoutRepository(),
      musicPractice: {
        ...emptyMusicPracticeRecapRepository,
        listCompositions: recapCompositions,
        listCompositionSessions: recapSessions,
      },
      plants: emptyPlantsRecapRepository,
    },
    bookQuotes: new InMemoryBookQuoteRepository(),
    movieQuotes: new InMemoryMovieQuoteRepository(),
    souvenirs: { list: async () => [] },
    now: () => NOW,
    compositions: { listCompositions, listSessions },
  };
  return {
    useCases: createTodayUseCases(deps),
    listCompositions,
    listSessions,
    recapCompositions,
    recapSessions,
  };
}

describe("compositionFocusCard", () => {
  it("names the recent composition, its stage, next objective and last session", async () => {
    const card = await compositionFocusCard({
      today: D,
      compositions: [composition()],
      sessions: [session()],
    });
    expect(card).toEqual({
      compositionId: A,
      title: "Nuit claire",
      stage: "arrangement",
      pinned: false,
      nextObjective: "caler les transitions",
      lastSessionDay: "2026-12-09",
      running: null,
    });
  });

  it("carries the running session (start, objective) of the focus", async () => {
    const running = session({
      id: "789a8291-1b64-4c7b-9bc8-f86ee481eba5",
      compositionId: B,
      date: D,
      startedAt: "2026-12-11T16:58:00.000Z",
      durationMinutes: null,
      objective: "finir le break",
    });
    const card = await compositionFocusCard({
      today: D,
      compositions: [composition(), composition({ id: B, title: "Pluie fine", stage: "idea" })],
      sessions: [session(), running],
    });
    expect(card).toMatchObject({
      compositionId: B,
      title: "Pluie fine",
      running: {
        sessionId: running.id,
        startedAt: "2026-12-11T16:58:00.000Z",
        objective: "finir le break",
      },
    });
  });

  it("says when the focus is pinned, and is null with nothing in focus", async () => {
    const pinned = composition({ focusPinnedAt: "2026-12-10T08:00:00.000Z", lastWorkedAt: null });
    expect(
      await compositionFocusCard({ today: D, compositions: [pinned], sessions: [] }),
    ).toMatchObject({ compositionId: A, pinned: true, lastSessionDay: null });
    expect(
      await compositionFocusCard({
        today: D,
        compositions: [composition({ status: "paused" })],
        sessions: [],
      }),
    ).toBeNull();
  });
});

describe("Aujourd'hui snapshot (022 US3)", () => {
  it("carries the focus decision read from the local stores, in the same first read", async () => {
    const { useCases } = setup([composition()], [session()]);
    const snapshot = await useCases.load();
    expect(snapshot.compositionFocus).toMatchObject({ compositionId: A, title: "Nuit claire" });
    // « En cours » has something to show with the tile alone.
    expect(snapshot.inProgress).toEqual([]);
    expect(snapshot.workout).toBeNull();
  });

  it("reads compositions once: the week sentence reuses the focus read", async () => {
    const deleted = composition({ id: B, deletedAt: "2026-12-10T08:00:00.000Z" });
    const { useCases, listCompositions, listSessions, recapCompositions, recapSessions } = setup(
      [composition(), deleted],
      [session(), session({ id: "6a5ffcbb-4362-450f-9bd4-104d1ce872a3", compositionId: B })],
    );
    const snapshot = await useCases.load();
    expect(listCompositions).toHaveBeenCalledTimes(1);
    expect(listSessions).toHaveBeenCalledTimes(1);
    expect(recapCompositions).not.toHaveBeenCalled();
    expect(recapSessions).not.toHaveBeenCalled();
    // 022 FR-077: « 1 séance de composition » (the deleted composition's session is not counted).
    expect(snapshot.week?.activities).toContainEqual({ kind: "compositionSession", count: 1 });
  });

  it("has no tile without the source, and none when nothing is in focus", async () => {
    const { useCases } = setup([composition({ status: "finished" })], []);
    expect((await useCases.load()).compositionFocus).toBeNull();
  });

  it("keeps the other blocks when the composition read fails", async () => {
    const { useCases, listSessions } = setup([composition()], []);
    listSessions.mockRejectedValueOnce(new Error("idb"));
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const snapshot = await useCases.load();
    expect(snapshot.compositionFocus).toBeNull();
    expect(snapshot.greeting.dateKey).toBe(D);
    error.mockRestore();
  });
});

describe("createTodayUseCases().load: compositions are content (022)", () => {
  it("does not welcome an account that only has compositions", async () => {
    const { useCases } = setup([composition()], []);
    expect((await useCases.load()).newAccount).toBe(false);
  });

  it("still welcomes an account whose only composition was deleted", async () => {
    const { useCases } = setup([composition({ deletedAt: "2026-12-01T10:00:00.000Z" })], []);
    expect((await useCases.load()).newAccount).toBe(true);
  });
});
