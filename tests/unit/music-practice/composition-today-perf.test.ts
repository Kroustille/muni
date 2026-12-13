import { describe, expect, it } from "vitest";

import { compositionTodayCards } from "@/application/music-practice/composition-focus";
import type { MusicComposition } from "@/domain/music-composition";
import { addDays } from "@/domain/music-practice/composition-day";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import { COMPOSITION_STAGES } from "@/domain/music-practice/composition-stage";
import { buildMusicComposition } from "./fixtures";

/**
 * 022 SC-014: the focus and stall rules over 200 compositions and 2 000 sessions stay well under
 * Aujourd'hui's budget. The phone is slower than the test machine: 20 ms here.
 */

const TODAY = "2026-12-11";
const BUDGET_MS = 20;
const uuid = (prefix: number, n: number) =>
  `${String(prefix).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const STATUSES: MusicComposition["status"][] = [
  "in_progress",
  "in_progress",
  "in_progress",
  "paused",
  "finished",
  "archived",
];

function library() {
  const compositions = Array.from({ length: 200 }, (_, index) => {
    const stamp = `${Date.parse(`${addDays(TODAY, -(index % 90) - 1)}T10:00:00.000Z`)}-0-dev`;
    return buildMusicComposition({
      id: uuid(1, index),
      title: `Morceau ${index}`,
      status: STATUSES[index % STATUSES.length]!,
      stage: COMPOSITION_STAGES[index % (COMPOSITION_STAGES.length - 1)]!,
      nextObjective: index % 3 === 0 ? "caler la basse" : null,
      lastWorkedAt: addDays(TODAY, -(index % 60)),
      focusPinnedAt: index === 19 ? "2026-12-01T10:00:00.000Z" : null,
      stallRemindedOn: index === 40 ? addDays(TODAY, -9) : null,
      // A few compositions still carry notes written before 022.
      sessionNotes:
        index % 25 === 0
          ? [
              { date: addDays(TODAY, -100), text: "une boucle" },
              { date: addDays(TODAY, -80), text: "la basse" },
            ]
          : [],
      fieldsUpdatedAt: { title: stamp, status: stamp, stage: stamp },
    });
  });
  const sessions: CompositionSession[] = Array.from({ length: 2000 }, (_, index) => ({
    id: uuid(2, index),
    compositionId: uuid(1, index % 200),
    date: addDays(TODAY, -((index * 7) % 120)),
    startedAt: null,
    endedAt: null,
    durationMinutes: 30 + (index % 90),
    objective: null,
    objectiveReached: null,
    stage: COMPOSITION_STAGES[index % 6]!,
    approach: null,
    note: null,
    deletedAt: index % 50 === 0 ? "2026-11-01T10:00:00.000Z" : null,
    fieldsUpdatedAt: {},
  }));
  return { compositions, sessions };
}

describe("focus and stall over a large library (SC-014)", () => {
  it(`decide in under ${BUDGET_MS} ms`, async () => {
    const { compositions, sessions } = library();
    const input = { today: TODAY, compositions, sessions };
    const cards = await compositionTodayCards(input); // warm-up, and a real answer
    expect(cards.focus?.compositionId).toBe(uuid(1, 19));
    const samples: number[] = [];
    for (let run = 0; run < 5; run += 1) {
      const start = performance.now();
      await compositionTodayCards(input);
      samples.push(performance.now() - start);
    }
    expect(Math.min(...samples)).toBeLessThan(BUDGET_MS);
  });
});
