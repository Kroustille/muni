import { describe, expect, it } from "vitest";

import type { UndoPlan } from "@/application/direct-edit/types";
import { emptyFields, parseTempo } from "@/components/music-practice/composition-settings";
import { createTrackPicks } from "@/components/music-practice/composition-track-picks";
import { menuActions } from "@/components/music-practice/composition-page-sheets";
import { editWorld } from "../direct-edit/fixtures";

/** 028 stage 5: what a composition's page reads, offers and says. */

const [A, B] = ["aaaaaaaa-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000002"];

describe("« Tempo »", () => {
  it("takes a whole number within its bounds, or nothing", () => {
    expect(["20", " 124 ", "400", ""].map(parseTempo)).toEqual([20, 124, 400, null]);
    for (const text of ["19", "401", "12,5", "-90", "vite"]) {
      expect(parseTempo(text), text).toEqual({
        error: "Le tempo est un nombre entre 20 et 400.",
      });
    }
  });
});

describe("the « + » line", () => {
  it("offers what is empty, in the order of FR-040, and « Renommer » is gone", async () => {
    const { compositions } = editWorld();
    const row = await compositions.createComposition({ title: "Esquisse" });
    const names = (one: typeof row) => emptyFields(one, () => undefined).map(({ name }) => name);
    expect(names(row)).toEqual([
      "prochaine séance",
      "notes",
      "lien",
      "style",
      "tempo",
      "humeur",
      "piste liée",
    ]);
    expect(names({ ...row, notes: "Nappe", linkedTrackIds: [A] })).not.toContain("piste liée");
    // Emptied by hand: an empty list is no track.
    expect(names({ ...row, linkedTrackIds: [] })).toContain("piste liée");
    expect(menuActions("in_progress", false)).toEqual([
      "pin",
      "pause",
      "finish",
      "archive",
      "delete",
    ]);
  });
});

describe("one opening of « Pistes liées »", () => {
  async function opening() {
    const { compositions, edits } = editWorld();
    const { id } = await compositions.createComposition({ title: "Esquisse" });
    const shown: { undo: UndoPlan; message: string }[] = [];
    const picks = createTrackPicks({
      compositionId: id,
      apply: async (edit) => (await edits.apply(edit))?.undo ?? null,
      show: (undo, message) => void shown.push({ undo, message }),
    });
    const linked = async () => (await compositions.getComposition(id))!.linkedTrackIds;
    return { picks, shown, linked, edits };
  }

  it("saves each pick, says it once closed, and undoes the whole", async () => {
    const { picks, shown, linked, edits } = await opening();
    await Promise.all([picks.pick(A, true), picks.pick(B, true)]);
    expect(await linked()).toEqual([A, B]);
    expect(shown).toEqual([]);
    await picks.closed();
    expect(shown.map(({ message }) => message)).toEqual(["2 pistes ajoutées"]);
    await edits.undo(shown[0]!.undo);
    expect(await linked()).toBeNull();
  });

  it("says nothing when the tracks are as they were, then goes on for the next opening", async () => {
    const { picks, shown, linked } = await opening();
    await picks.pick(A, true);
    await picks.pick(A, false);
    await picks.closed();
    await picks.closed();
    expect(shown).toEqual([]);
    expect(await linked()).toEqual([]);

    await picks.pick(A, true);
    await picks.closed();
    await picks.pick(A, false);
    await picks.pick(B, true);
    await picks.closed();
    await picks.pick(B, false);
    await picks.closed();
    expect(shown.map(({ message }) => message)).toEqual([
      "Piste ajoutée",
      "Pistes liées modifiées",
      "Piste retirée",
    ]);
  });
});
