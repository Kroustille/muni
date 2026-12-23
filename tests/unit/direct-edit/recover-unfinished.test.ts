import { beforeEach, describe, expect, it } from "vitest";

import { recoverUnfinishedTexts } from "@/application/direct-edit/recover-unfinished";
import { textFingerprint } from "@/application/direct-edit/text-rules";
import type { FieldRef } from "@/application/direct-edit/types";
import type { UnfinishedTexts } from "@/application/direct-edit/unfinished-texts";
import type { UnfinishedText } from "@/application/ports/unfinished-text-store";

import { editWorld } from "./fixtures";

let world: ReturnType<typeof editWorld>;
let copies: UnfinishedText[];
let dinner: string;

beforeEach(async () => {
  world = editWorld();
  copies = [];
  const created = await world.souvenirs.createSouvenir({ title: "Dîner", body: "Il pleuvait" });
  dinner = created.id;
});

const field = (name: string): FieldRef => ({
  owner: { kind: "souvenir", id: dinner },
  field: name,
});

function left(name: string, text: string, overrides: Partial<UnfinishedText> = {}): UnfinishedText {
  const stored = name === "title" ? "Dîner" : "Il pleuvait";
  const copy = {
    ...field(name),
    tab: `tab-${copies.length}`,
    text,
    from: textFingerprint(stored),
    at: copies.length,
    refused: false,
    ...overrides,
  };
  copies.push(copy);
  return copy;
}

const recover = (edits: Parameters<typeof recoverUnfinishedTexts>[0]["edits"] = world.edits) =>
  recoverUnfinishedTexts({
    unfinished: {
      leftovers: async () => [...copies],
      drop: (copy) => {
        copies = copies.filter((other) => other !== copy);
      },
    } as UnfinishedTexts,
    edits,
  });

const now = async () => (await world.souvenirs.getSouvenir(dinner, { includeDeleted: true }))!;

describe("recovering the words after a crash", () => {
  it("saves an idea's, unless its text changed since", async () => {
    const [kept, moved] = [
      await world.ideas.createIdea({ text: "Un banc" }),
      await world.ideas.createIdea({ text: "Un puits" }),
    ];
    for (const { id, notes } of [kept, moved]) {
      left("text", `${notes} bleu`, {
        owner: { kind: "idea", id },
        from: textFingerprint(notes!),
      });
    }
    await world.ideas.updateIdeaText(moved.id, "Un puits à sec");
    const { saved, offered } = await recover();
    expect(saved).toHaveLength(1);
    expect(await world.items.getItem(kept.id)).toMatchObject({
      title: "Un banc bleu",
      notes: "Un banc bleu",
    });
    expect(offered.map(({ text }) => text)).toEqual(["Un puits bleu"]);
    expect((await world.items.getItem(moved.id))!.notes).toBe("Un puits à sec");
  });

  it("saves them when the field still holds the text they started from", async () => {
    left("title", "Dîner chez Léa ");
    left("body", "Il pleuvait, puis non");
    const { saved, offered } = await recover();
    expect(await now()).toMatchObject({ title: "Dîner chez Léa", body: "Il pleuvait, puis non" });
    expect(saved.map(({ ref }) => ref)).toEqual([field("title"), field("body")]);
    expect([offered, copies]).toEqual([[], []]);

    await world.edits.undo(saved[0]!.undo);
    expect((await now()).title).toBe("Dîner");
  });

  it("saves an emptied text that may be empty", async () => {
    left("body", "");
    expect((await recover()).saved).toHaveLength(1);
    expect((await now()).body).toBeNull();
  });

  it("removes a copy the field already holds, refused or not, and writes nothing", async () => {
    await world.souvenirs.updateSouvenir(dinner, { body: "Il neigeait" });
    world.souvenirStore.queued.clear();
    left("title", " Dîner ", { refused: true });
    left("body", "Il neigeait");
    expect(await recover()).toEqual({ saved: [], offered: [] });
    expect(copies).toEqual([]);
    expect(await world.souvenirStore.outbox()).toEqual([]);
  });

  it("offers them when the field changed, when they were refused or are too long", async () => {
    await world.souvenirs.updateSouvenir(dinner, { body: "Il neigeait" });
    const expected = [
      left("body", "Il pleuvait, puis non"),
      left("title", "Dîner chez Léa", { refused: true }),
      left("title", "a".repeat(201)),
    ];
    const { saved, offered } = await recover();
    expect(saved).toEqual([]);
    expect(offered).toHaveLength(3);
    expect(offered).toEqual(expect.arrayContaining(expected));
    expect(copies).toEqual(expected);
    expect(await now()).toMatchObject({ title: "Dîner", body: "Il neigeait" });
  });

  it("offers them when the thing was deleted, or isn't known here", async () => {
    left("title", "Dîner chez Léa");
    left("title", "Autre", { owner: { kind: "item", id: "inconnu" } });
    await world.souvenirs.deleteSouvenir(dinner);
    const { saved, offered } = await recover();
    expect([saved.length, offered.length, copies.length]).toEqual([0, 2, 2]);
    expect((await now()).title).toBe("Dîner");
  });

  it("offers the words of a field it has no rule for", async () => {
    left("place", "Lyon");
    expect((await recover()).offered).toHaveLength(1);
    expect((await now()).place).toBeNull();
  });

  it("drops an emptied text it can't save: it holds no words", async () => {
    left("title", " ");
    left("body", "", { from: "autre" });
    expect(await recover()).toEqual({ saved: [], offered: [] });
    expect(copies).toEqual([]);
    expect(await now()).toMatchObject({ title: "Dîner", body: "Il pleuvait" });
  });

  it("saves the newest of two copies of one field, and offers the other", async () => {
    const older = left("title", "Dîner chez Paul");
    left("title", "Dîner chez Léa");
    const { offered } = await recover();
    expect((await now()).title).toBe("Dîner chez Léa");
    expect(offered).toEqual([older]);
  });

  it("offers them when a change lands just before the save", async () => {
    left("title", "Dîner chez Léa");
    const { edits, souvenirs } = world;
    const { saved, offered } = await recover({
      textOf: edits.textOf,
      apply: async (edit) => {
        await souvenirs.updateSouvenir(dinner, { title: "Souper" });
        return edits.apply(edit);
      },
    });
    expect([saved.length, offered.length]).toEqual([0, 1]);
    expect((await now()).title).toBe("Souper");
  });

  it("removes the copy when another tab has just saved the same words", async () => {
    left("title", "Dîner chez Léa");
    const { edits, souvenirs } = world;
    const result = await recover({
      textOf: edits.textOf,
      apply: async (edit) => {
        await souvenirs.updateSouvenir(dinner, { title: "Dîner chez Léa" });
        return edits.apply(edit);
      },
    });
    expect(result).toEqual({ saved: [], offered: [] });
    expect(copies).toEqual([]);
  });

  it("keeps the words when the save fails, and goes on with the others", async () => {
    left("body", "Il pleuvait, puis non");
    const failing = left("title", "Dîner chez Léa");
    const { edits } = world;
    const { saved, offered } = await recover({
      textOf: edits.textOf,
      apply: async (edit) => {
        if ("title" in edit.change({ ...(await now()) } as never)) throw new Error("quota");
        return edits.apply(edit);
      },
    });
    expect([saved.length, offered]).toEqual([1, [failing]]);
    expect(copies).toEqual([failing]);
  });
});
