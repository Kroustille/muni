import { describe, expect, it } from "vitest";

import { EditTargetGoneError } from "@/application/direct-edit/types";
import type { PlantSeasonalHint } from "@/domain/plant";

import { editWorld } from "./fixtures";

const HINT: PlantSeasonalHint = {
  id: "55555555-5555-4555-8555-000000000001",
  seasonKey: "summer",
  monthRangeText: null,
  actionText: "Brumiser",
  sortOrder: 0,
};

/** 028 stage 6: a plant and a culture through the one door. */
describe("plants and cultures through the one door", () => {
  it("« Annuler » of a plant puts back the changed field, and nothing written since", async () => {
    const { edits, plants } = editWorld();
    const { id } = await plants.createPlant({ title: "Ficus" });
    const owner = { kind: "plant" as const, id };
    const renamed = await edits.apply({ owner, change: () => ({ title: "Ficus lyrata" }) });
    expect(renamed!.before).toEqual({ title: "Ficus" });
    await edits.apply({ owner, change: () => ({ locationTag: "outdoor" as const }) });
    await plants.editPlant(id, () => ({ seasonalHints: [HINT], notes: "Terreau neuf" }));
    await edits.undo(renamed!.undo);
    expect(await plants.getPlant(id)).toMatchObject({
      title: "Ficus",
      locationTag: "outdoor",
      notes: "Terreau neuf",
      seasonalHints: [HINT],
    });
    // The value it has: nothing to undo.
    expect(await edits.apply({ owner, change: () => ({ title: " Ficus " }) })).toBeNull();
    expect(await edits.textOf({ owner, field: "notes" })).toEqual({
      state: "live",
      text: "Terreau neuf",
    });
  });

  it("a deleted plant comes back whole with « Annuler », and can't be edited meanwhile", async () => {
    const { edits, plants } = editWorld();
    const plant = await plants.createPlant({ title: "Basilic" });
    const owner = { kind: "plant" as const, id: plant.id };
    const undo = await edits.remove(owner);
    expect(await plants.listPlants()).toEqual([
      expect.objectContaining({ id: plant.id, deletedAt: expect.any(String) }),
    ]);
    await expect(edits.apply({ owner, change: () => ({ notes: "x" }) })).rejects.toThrow(
      EditTargetGoneError,
    );
    await expect(edits.remove(owner)).rejects.toThrow(EditTargetGoneError);
    await edits.undo(undo);
    const { fieldsUpdatedAt: _stamps, ...back } = (await plants.getPlant(plant.id))!;
    expect(back).toEqual({ ...plant, fieldsUpdatedAt: undefined });
  });

  it("each text of a culture is changed, emptied and undone alone", async () => {
    const { edits, cultures } = editWorld();
    const { id } = await cultures.createCulture({ title: "Tomates" });
    const owner = { kind: "culture" as const, id };
    const added = await edits.apply({ owner, change: () => ({ variety: "Cœur de bœuf" }) });
    await edits.apply({ owner, change: () => ({ locationNote: "Bac sud" }) });
    await edits.undo(added!.undo);
    expect(await cultures.getCulture(id)).toMatchObject({
      title: "Tomates",
      variety: null,
      locationNote: "Bac sud",
      notes: null,
    });
    const emptied = await edits.apply({ owner, change: () => ({ locationNote: null }) });
    expect(emptied!.before).toEqual({ locationNote: "Bac sud" });
    await edits.undo(await edits.remove(owner));
    expect((await cultures.getCulture(id))!.deletedAt).toBeNull();
  });
});
