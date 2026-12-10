import { describe, expect, it } from "vitest";

import { createMusicPracticeRecapQuery } from "@/application/music-practice/practice-recap-query";
import { musicPracticeRecapContributor } from "@/application/recap/contributors/music-practice-contributor";
import { createRecapTestDeps } from "../recap/recap-fixtures";
import {
  buildDjSet,
  buildLearningPiece,
  buildMusicComposition,
  buildPracticeExercise,
  buildPracticeInstrument,
  buildPracticeLog,
} from "./fixtures";

const GUITAR = "33333333-3333-4333-8333-000000000001";
const PIANO = "33333333-3333-4333-8333-000000000002";
const IMPRO = "44444444-4444-4444-8444-000000000001";
const ARPEGES = "44444444-4444-4444-8444-000000000002";
const PIECE = "88888888-8888-4888-8888-000000000001";

const list = <T>(rows: T[]) => ({ list: async () => rows });

function query() {
  return createMusicPracticeRecapQuery({
    compositions: list([buildMusicComposition({ status: "finished", finishedAt: "2026-06-10" })]),
    djSets: list([buildDjSet()]),
    instruments: list([
      buildPracticeInstrument({ id: GUITAR, name: "Guitare" }),
      buildPracticeInstrument({ id: PIANO, name: "Piano" }),
    ]),
    exercises: list([
      buildPracticeExercise({ id: IMPRO, title: "Impro sur la gamme de la mineur" }),
      buildPracticeExercise({ id: ARPEGES, title: "Arpèges" }),
    ]),
    learningPieces: list([buildLearningPiece({ id: PIECE, title: "Blackbird" })]),
    logs: list([
      buildPracticeLog({
        id: "77777777-7777-4777-8777-000000000001",
        practicedAt: "2026-06-12",
        instrumentId: GUITAR,
        exerciseIds: [IMPRO, ARPEGES],
      }),
      buildPracticeLog({
        id: "77777777-7777-4777-8777-000000000002",
        practicedAt: "2026-06-12",
        instrumentId: PIANO,
        exerciseIds: [ARPEGES, "44444444-4444-4444-8444-00000000dead"],
      }),
      buildPracticeLog({
        id: "77777777-7777-4777-8777-000000000003",
        practicedAt: "2026-06-13",
        learningPieceId: PIECE,
      }),
    ]),
  });
}

describe("music practice récap rows read on the device", () => {
  it("names each log's exercises, instrument and piece", async () => {
    const rows = await query().listPracticeLogs();
    expect(rows).toEqual([
      expect.objectContaining({
        practicedAt: "2026-06-12",
        exerciseTitles: ["Impro sur la gamme de la mineur", "Arpèges"],
        instrumentName: "Guitare",
        learningPieceTitle: null,
      }),
      expect.objectContaining({ exerciseTitles: ["Arpèges"], instrumentName: "Piano" }),
      expect.objectContaining({ learningPieceTitle: "Blackbird", instrumentName: null }),
    ]);
    expect(await query().listCompositions()).toHaveLength(1);
    expect(await query().listDjSets()).toHaveLength(1);
  });

  it("gives a guitar and a piano session of the same day their own récap line", async () => {
    const deps = createRecapTestDeps({ musicPractice: query() });
    const lines = await musicPracticeRecapContributor.collectAchievements(deps, {
      startDate: "2026-06-12",
      endDate: "2026-06-12",
      timeZone: "Europe/Paris",
    });
    expect(lines.map((line) => [line.title, line.subtitle])).toEqual([
      ["Impro sur la gamme de la mineur", "Impro sur la gamme de la mineur, Arpèges · Guitare"],
      ["Arpèges", "Arpèges · Piano"],
    ]);
  });
});
