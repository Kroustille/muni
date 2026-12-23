import { describe, expect, it } from "vitest";

import {
  dayNoteField,
  dayNoteName,
  exerciseNames,
  mergeExercises,
  withDayNote,
  withNotesOf,
} from "@/domain/fitness/exercise-identity";
import type { LoggedExercise } from "@/domain/fitness/workout-log";

import { doneSet, loggedExercise } from "./fixtures";

const KEY = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_KEY = "aaaaaaaa-0000-4000-8000-000000000002";

const of = (exerciseId: string, more: Partial<LoggedExercise> = {}): LoggedExercise => {
  const row = loggedExercise({ exerciseId, nameFrSnapshot: exerciseId, sets: [{}], ...more });
  if (more.templateExerciseKey === undefined) delete row.templateExerciseKey;
  if (more.note === undefined) delete row.note;
  return row;
};
const ids = (rows: LoggedExercise[]) => rows.map((row) => `${row.exerciseId} ${row.note ?? "-"}`);

describe("the name of an exercise (028 T2896)", () => {
  it("is its séance row's key, else its catalog id and rank: moving it changes nothing", () => {
    const bench = of("bench", { templateExerciseKey: KEY });
    const again = of("bench", { templateExerciseKey: OTHER_KEY });
    const first = of("squat");
    const second = of("squat", { sets: [{ reps: 1 }] });
    const names = exerciseNames([bench, first, again, second]);
    expect(new Set(names).size).toBe(4);
    const [b, f, a, s] = names;
    expect(exerciseNames([again, first, second, bench])).toEqual([a, f, s, b]);
  });

  it("gives its note a field of the page", () => {
    const [name] = exerciseNames([of("bench")]);
    expect(dayNoteName(dayNoteField(name!))).toBe(name);
    expect(dayNoteName("title")).toBeNull();
  });
});

describe("withDayNote", () => {
  const rows = [of("bench", { note: "Lent" }), of("squat")];
  const [, squat] = exerciseNames(rows);

  it("writes the one named, removes an emptied one, and says when it is gone", () => {
    expect(ids(withDayNote(rows, squat!, "Dos droit")!)).toEqual(["bench Lent", "squat Dos droit"]);
    const emptied = withDayNote(rows, exerciseNames(rows)[0]!, null)!;
    expect(emptied[0]).not.toHaveProperty("note");
    expect(withDayNote([rows[0]!], squat!, "Dos droit")).toBeNull();
  });
});

describe("withNotesOf", () => {
  it("takes the row's notes, by exercise, and nothing else", () => {
    const mine = [of("squat", { sets: [{ reps: 5 }] }), of("bench", { note: "Lent" })];
    const row = [of("bench"), of("squat", { note: "Dos droit" })];
    const followed = withNotesOf(mine, row);
    expect(ids(followed)).toEqual(["squat Dos droit", "bench -"]);
    expect(followed[0]!.sets).toEqual([{ reps: 5 }]);
    expect(withNotesOf(followed, row)).toBe(followed);
  });

  it("leaves two exercises of the same name alone once one of them went", () => {
    const mine = [of("squat", { note: "Deuxième" })];
    expect(withNotesOf(mine, [of("squat", { note: "Première" }), of("squat")])).toBe(mine);
  });
});

describe("mergeExercises: what was corrected here, on the row as it is now", () => {
  const from = [of("bench", { note: "Lent" }), of("squat"), of("plank")];
  const corrected = [of("bench", { note: "Lent", sets: [doneSet()] }), from[1]!, from[2]!];

  it("is exactly what is on screen when nothing changed elsewhere", () => {
    expect(mergeExercises({ from, mine: corrected, row: structuredClone(from) })).toBe(corrected);
    expect(mergeExercises({ from, mine: [], row: from })).toEqual([]);
  });

  it("keeps a note written elsewhere on an exercise whose sets changed here", () => {
    const row = [of("bench", { note: "Coudes serrés" }), from[1]!, from[2]!];
    const [bench] = mergeExercises({ from, mine: corrected, row });
    expect(bench).toMatchObject({ note: "Coudes serrés", sets: [doneSet()] });
    const emptied = mergeExercises({ from, mine: corrected, row: [of("bench"), ...from.slice(1)] });
    expect(emptied[0]).not.toHaveProperty("note");
  });

  it("keeps the note written here when both changed", () => {
    const mine = [of("bench", { note: "Ici" }), ...from.slice(1)];
    const row = [of("bench", { note: "Ailleurs" }), ...from.slice(1)];
    expect(mergeExercises({ from, mine, row })[0]!.note).toBe("Ici");
  });

  it("keeps the sets corrected elsewhere on an exercise untouched here", () => {
    const squat = of("squat", { sets: [doneSet({ reps: 3 })] });
    const merged = mergeExercises({ from, mine: corrected, row: [from[0]!, squat, from[2]!] });
    expect(merged).toEqual([corrected[0], squat, from[2]]);
  });

  it("keeps one added elsewhere, the order of this screen, and one removed here stays removed", () => {
    const added = of("row", { sets: [doneSet()] });
    const mine = [corrected[0]!, from[2]!];
    expect(ids(mergeExercises({ from, mine, row: [added, ...from] }))).toEqual([
      "bench Lent",
      "plank -",
      "row -",
    ]);
  });

  it("never drops a set on screen: an exercise removed elsewhere stays", () => {
    expect(mergeExercises({ from, mine: corrected, row: from.slice(1) })).toEqual(corrected);
  });

  it("does not mix two exercises of the same name when their number changed", () => {
    const twice = [of("squat", { note: "Un" }), of("squat", { note: "Deux" })];
    const mine = [of("squat", { note: "Deux", sets: [doneSet()] })];
    const row = [of("squat", { note: "Un, ailleurs" }), twice[1]!];
    expect(mergeExercises({ from: twice, mine, row })).toEqual(mine);
  });

  it("keeps both when each device added the same exercise", () => {
    const here = of("row", { sets: [doneSet({ reps: 1 })] });
    const there = of("row", { sets: [doneSet({ reps: 2 })] });
    expect(mergeExercises({ from: [], mine: [here], row: [there] })).toEqual([here, there]);
    expect(mergeExercises({ from: [], mine: [here], row: [structuredClone(here)] })).toEqual([
      here,
    ]);
  });
});
