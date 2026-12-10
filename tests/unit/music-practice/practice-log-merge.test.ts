import { describe, expect, it } from "vitest";

import {
  exerciseStampKey,
  mergePracticeLog,
  practiceLogToWire,
  type PracticeLog,
} from "@/domain/practice-log";
import { buildPracticeLog } from "./fixtures";

const E1 = "44444444-4444-4444-8444-000000000001";
const E2 = "44444444-4444-4444-8444-000000000002";
const E3 = "44444444-4444-4444-8444-000000000003";
const at = (ms: number, device = "a") => `${ms}-0-${device}`;

const wire = (overrides: Partial<PracticeLog>) =>
  practiceLogToWire(buildPracticeLog({ fieldsUpdatedAt: { practicedAt: at(1) }, ...overrides }));

describe("merging a day log's exercises one by one (two devices, one log)", () => {
  it("keeps an exercise added on each device instead of the later array", () => {
    const phone = wire({
      exerciseIds: [E1],
      fieldsUpdatedAt: { exerciseIds: at(10), [exerciseStampKey(E1)]: at(10) },
    });
    const desktop = wire({
      exerciseIds: [E2],
      fieldsUpdatedAt: { exerciseIds: at(20, "b"), [exerciseStampKey(E2)]: at(20, "b") },
    });

    expect(mergePracticeLog(phone, desktop).exercise_ids.sort()).toEqual([E1, E2]);
    expect(mergePracticeLog(desktop, phone).exercise_ids.sort()).toEqual([E1, E2]);
    expect(mergePracticeLog(phone, desktop).fields_updated_at).toMatchObject({
      exercise_ids: at(20, "b"),
      [exerciseStampKey(E1)]: at(10),
      [exerciseStampKey(E2)]: at(20, "b"),
    });
  });

  it("lets a later undo remove the exercise everywhere, and a later tap bring it back", () => {
    const both = {
      exerciseIds: [E1, E2],
      fieldsUpdatedAt: {
        exerciseIds: at(20),
        [exerciseStampKey(E1)]: at(10),
        [exerciseStampKey(E2)]: at(20),
      },
    };
    const undone = wire({
      exerciseIds: [E1],
      fieldsUpdatedAt: {
        ...both.fieldsUpdatedAt,
        exerciseIds: at(30),
        [exerciseStampKey(E2)]: at(30),
      },
    });
    const stale = wire({ ...both, fieldsUpdatedAt: { ...both.fieldsUpdatedAt } });
    expect(mergePracticeLog(stale, undone).exercise_ids).toEqual([E1]);
    expect(mergePracticeLog(undone, stale).exercise_ids).toEqual([E1]);

    const tappedAgain = wire({
      exerciseIds: [E1, E2, E3],
      fieldsUpdatedAt: {
        ...both.fieldsUpdatedAt,
        exerciseIds: at(40, "b"),
        [exerciseStampKey(E2)]: at(40, "b"),
        [exerciseStampKey(E3)]: at(40, "b"),
      },
    });
    expect(mergePracticeLog(undone, tappedAgain).exercise_ids.sort()).toEqual([E1, E2, E3]);
  });

  it("lets the array's last writer decide for exercises no tap ever stamped", () => {
    const legacy = wire({ exerciseIds: [E1], fieldsUpdatedAt: { exerciseIds: at(10, "b") } });
    const tapped = wire({
      exerciseIds: [E1, E2],
      fieldsUpdatedAt: { exerciseIds: at(20), [exerciseStampKey(E2)]: at(20) },
    });
    expect(mergePracticeLog(legacy, tapped).exercise_ids).toEqual([E1, E2]);

    const removedLater = wire({
      exerciseIds: [],
      fieldsUpdatedAt: { exerciseIds: at(30, "b") },
    });
    // E1 was never tapped: the later array drops it; E2 was tapped and stays.
    expect(mergePracticeLog(removedLater, tapped).exercise_ids).toEqual([E2]);
    expect(
      mergePracticeLog(
        wire({ exerciseIds: [E3], fieldsUpdatedAt: {} }),
        wire({
          exerciseIds: [E3],
          fieldsUpdatedAt: {},
        }),
      ).exercise_ids,
    ).toEqual([E3]);
  });
});
