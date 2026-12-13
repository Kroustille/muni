import { describe, expect, it } from "vitest";

import { createMusicCompositionUseCases } from "@/application/music-practice/composition";
import type { MusicComposition } from "@/domain/music-composition";
import { oldNotesAsSessions } from "@/domain/music-practice/composition-session";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { COMPOSITION_NOW, OLD_SESSION_NOTES, buildComposition } from "./fixtures";

const meta = {
  data: new Map<string, unknown>(),
  get: async (key: string) => meta.data.get(key) as never,
  set: async (key: string, value: unknown) => {
    meta.data.set(key, value);
  },
};

/** 022 FR-040–FR-043: old 012 notes are read as sessions; 022 never appends to them. */
describe("old composition session notes", () => {
  it("are never appended to and survive every 022 composition write", async () => {
    const compositions = memorySyncedStore<MusicComposition>();
    const uc = createMusicCompositionUseCases({
      compositions: compositions as never,
      meta,
      idGenerator: { newId: () => "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" },
      now: () => Date.parse(COMPOSITION_NOW),
    });
    const row = buildComposition("old_notes");
    await compositions.upsert(row);
    expect(uc).not.toHaveProperty("appendSessionNote");
    await uc.setStage(row.id, "mixing");
    await uc.setNextObjective(row.id, "Basse");
    await uc.toggleChecklistItem(row.id, "mixing.levels");
    await uc.recordSessionWork(row.id, { day: "2026-12-10" });
    const after = await compositions.get(row.id);
    expect(after?.sessionNotes).toEqual(OLD_SESSION_NOTES);
    expect(after?.fieldsUpdatedAt.sessionNotes).toBe(row.fieldsUpdatedAt.sessionNotes);
  });

  it("read as three sessions with only a day and a note", async () => {
    const sessions = await oldNotesAsSessions(buildComposition("old_notes"), new Set());
    expect(sessions.map((s) => [s.date, s.note, s.legacy])).toEqual(
      OLD_SESSION_NOTES.map((note) => [note.date, note.text, true]),
    );
    expect(new Set(sessions.map((s) => s.id)).size).toBe(3);
  });
});
