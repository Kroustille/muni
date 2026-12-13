import { describe, expect, it } from "vitest";

import { createMusicPracticeSyncApply } from "@/application/music-practice-sync";
import { createPracticeLogUseCases } from "@/application/music-practice/practice-log";
import type { MusicPracticeLearningPieceRepository } from "@/application/ports/music-practice-learning-piece-repository";
import type { MusicPracticeLogRepository } from "@/application/ports/music-practice-log-repository";
import { createMusicPracticeSyncEngine } from "@/application/sync/music-practice-sync-engine";
import type { PracticeLog } from "@/domain/practice-log";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { InMemoryMusicPracticeRemoteStore } from "../../helpers/in-memory-music-practice-remote-store";
import { memorySyncedStore } from "../../helpers/memory-synced-store";

const GUITAR = "33333333-3333-4333-8333-000000000001";
const PIANO = "33333333-3333-4333-8333-000000000002";
const IMPRO = { exerciseId: "44444444-4444-4444-8444-000000000001", exerciseTitle: "Impro" };
const ARPEGES = { exerciseId: "44444444-4444-4444-8444-000000000002", exerciseTitle: "Arpèges" };
const DAY = "2026-06-15";

/** Wall time both devices read (their clocks agree); each call moves it on by a second. */
let wallMs = Date.UTC(2026, 5, 15, 8);

/** A phone or a desktop: its own IndexedDB stand-in and device id, one shared server. */
function device(remote: InMemoryMusicPracticeRemoteStore, deviceId: string) {
  const logs = memorySyncedStore<PracticeLog>();
  const meta = new InMemoryItemRepository().meta;
  const store = () => memorySyncedStore() as never;
  const useCases = createPracticeLogUseCases({
    logs: logs as MusicPracticeLogRepository,
    learningPieces: store() as MusicPracticeLearningPieceRepository,
    meta,
    idGenerator: { newId: () => deviceId },
    now: () => (wallMs += 1000),
  });
  const engine = createMusicPracticeSyncEngine({
    meta,
    remote,
    sync: createMusicPracticeSyncApply({
      compositions: store(),
      djSets: store(),
      instruments: store(),
      exercises: store(),
      plans: store(),
      logs: logs as never,
      learningPieces: store(),
      compositionSessions: store(),
    }),
    pullLimit: 50,
    sleep: async () => {},
  });
  const live = () => [...logs.rows.values()].filter((row) => row.deletedAt === null);
  return { useCases, sync: () => engine.run(), live, logs };
}

describe("« Pratiqué aujourd'hui » on two devices tapping offline the same day", () => {
  it("ends with one log per day and instrument holding both exercises, on both devices", async () => {
    const remote = new InMemoryMusicPracticeRemoteStore();
    const phone = device(remote, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const desktop = device(remote, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");

    await phone.useCases.markExercisePractised({ ...IMPRO, instrumentId: GUITAR, date: DAY });
    await desktop.useCases.markExercisePractised({ ...ARPEGES, instrumentId: GUITAR, date: DAY });
    await desktop.useCases.markExercisePractised({ ...ARPEGES, instrumentId: PIANO, date: DAY });

    await desktop.sync();
    await phone.sync();
    await desktop.sync();

    expect(remote.snapshot().logs).toHaveLength(2);
    for (const side of [phone, desktop]) {
      const guitar = side.live().filter((row) => row.instrumentId === GUITAR);
      expect(guitar).toHaveLength(1);
      expect([...guitar[0]!.exerciseIds].sort()).toEqual(
        [IMPRO.exerciseId, ARPEGES.exerciseId].sort(),
      );
      expect(side.live().filter((row) => row.instrumentId === PIANO)).toHaveLength(1);
    }
  });

  it("keeps the phone's note when the desktop later taps the same day without one", async () => {
    const remote = new InMemoryMusicPracticeRemoteStore();
    const phone = device(remote, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const desktop = device(remote, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");

    await phone.useCases.markExercisePractised({
      ...IMPRO,
      instrumentId: GUITAR,
      date: DAY,
      note: "essayé en dorien",
    });
    await desktop.useCases.markExercisePractised({ ...ARPEGES, instrumentId: GUITAR, date: DAY });
    await phone.sync();
    await desktop.sync();
    await phone.sync();

    for (const side of [phone, desktop]) {
      expect(side.live().map((row) => row.notes)).toEqual(["Impro : essayé en dorien"]);
    }
  });

  it("an undo on one device removes only that exercise everywhere, and a later tap revives the day", async () => {
    const remote = new InMemoryMusicPracticeRemoteStore();
    const phone = device(remote, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const desktop = device(remote, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    await phone.useCases.markExercisePractised({ ...IMPRO, instrumentId: GUITAR, date: DAY });
    await desktop.useCases.markExercisePractised({ ...ARPEGES, instrumentId: GUITAR, date: DAY });
    await desktop.sync();
    await phone.sync();
    await desktop.sync();

    await phone.useCases.unmarkExercisePractised({ ...IMPRO, date: DAY, instrumentId: GUITAR });
    await phone.sync();
    await desktop.sync();
    for (const side of [phone, desktop]) {
      expect(side.live().map((row) => row.exerciseIds)).toEqual([[ARPEGES.exerciseId]]);
    }

    await desktop.useCases.unmarkExercisePractised({ ...ARPEGES, date: DAY, instrumentId: GUITAR });
    await desktop.sync();
    await phone.sync();
    expect(phone.live()).toEqual([]);
    expect(desktop.live()).toEqual([]);

    const revived = await phone.useCases.markExercisePractised({
      ...IMPRO,
      instrumentId: GUITAR,
      date: DAY,
    });
    await phone.sync();
    await desktop.sync();
    expect(remote.snapshot().logs).toHaveLength(1);
    expect(desktop.live().map((row) => [row.id, row.exerciseIds])).toEqual([
      [revived.log.id, [IMPRO.exerciseId]],
    ]);
  });
});
