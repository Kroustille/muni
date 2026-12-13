import { describe, expect, it } from "vitest";

import {
  COMPOSITION_APPROACHES,
  firstApproachIndex,
  nextApproachIndex,
  type CompositionApproach,
} from "@/domain/music-practice/composition-approaches";
import fr from "@/i18n/fr.json";

/** contracts/focus-and-stall-rules.md § Approach order. */

type Tried = {
  approach: CompositionApproach | null;
  date: string;
  startedAt?: string | null;
  id: string;
  deletedAt?: string | null;
};

function sessions(...rows: Tried[]) {
  return rows.map((row) => ({
    startedAt: null,
    deletedAt: null,
    ...row,
  }));
}

const first = (...rows: Tried[]) => COMPOSITION_APPROACHES[firstApproachIndex(sessions(...rows))];

describe("firstApproachIndex (approach order table)", () => {
  it("1: none tried → loop_eight_bars", () => {
    expect(first()).toBe("loop_eight_bars");
    expect(first({ approach: null, date: "2026-12-10", id: "s1" })).toBe("loop_eight_bars");
  });

  it("2: loop_eight_bars → reference_track", () => {
    expect(first({ approach: "loop_eight_bars", date: "2026-12-01", id: "s1" })).toBe(
      "reference_track",
    );
  });

  it("3: loop_eight_bars then other_element → separate_sound_design", () => {
    expect(
      first(
        { approach: "loop_eight_bars", date: "2026-12-01", id: "s1" },
        { approach: "other_element", date: "2026-12-05", id: "s2" },
      ),
    ).toBe("separate_sound_design");
  });

  it("4: take_break wraps → loop_eight_bars", () => {
    expect(first({ approach: "take_break", date: "2026-12-01", id: "s1" })).toBe(
      "loop_eight_bars",
    );
  });

  it("5: a deleted session's approach is ignored → loop_eight_bars", () => {
    expect(
      first({
        approach: "reference_track",
        date: "2026-12-01",
        id: "s1",
        deletedAt: "2026-12-02T10:00:00.000Z",
      }),
    ).toBe("loop_eight_bars");
  });

  it("6: same day, the later start wins → reference_track", () => {
    expect(
      first(
        {
          approach: "other_element",
          date: "2026-12-10",
          startedAt: "2026-12-10T19:00:00.000Z",
          id: "s-b",
        },
        {
          approach: "loop_eight_bars",
          date: "2026-12-10",
          startedAt: "2026-12-10T20:00:00.000Z",
          id: "s-a",
        },
      ),
    ).toBe("reference_track");
  });

  it("7: a manual session today beats a timer session yesterday → take_break", () => {
    expect(
      first(
        {
          approach: "reference_track",
          date: "2026-12-09",
          startedAt: "2026-12-09T20:00:00.000Z",
          id: "s-z",
        },
        { approach: "separate_sound_design", date: "2026-12-10", id: "s-a" },
      ),
    ).toBe("take_break");
  });

  it("breaks a full tie by the larger id", () => {
    expect(
      first(
        { approach: "loop_eight_bars", date: "2026-12-10", id: "s-a" },
        { approach: "other_element", date: "2026-12-10", id: "s-b" },
      ),
    ).toBe("separate_sound_design");
  });
});

describe("nextApproachIndex", () => {
  it("walks the five approaches and wraps after the fifth", () => {
    const walked = [0];
    for (let step = 0; step < 5; step += 1) walked.push(nextApproachIndex(walked.at(-1)!));
    expect(walked).toEqual([0, 1, 2, 3, 4, 0]);
  });
});

describe("approach copy", () => {
  const messages = fr as Record<string, string>;

  it.each(COMPOSITION_APPROACHES)("%s has a name, a text and an objective unless resting", (id) => {
    expect(messages[`musicPractice.approach.${id}.name`]).toBeTruthy();
    expect(messages[`musicPractice.approach.${id}.text`]).toBeTruthy();
    const objective = messages[`musicPractice.approach.${id}.objective`];
    if (id === "take_break") expect(objective).toBeUndefined();
    else expect(objective).toBeTruthy();
  });
});
