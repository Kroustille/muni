import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { textFingerprint } from "@/application/direct-edit/text-rules";
import type { UnfinishedText } from "@/application/ports/unfinished-text-store";

import { editWorld, TODAY } from "./fixtures";

/** 028 T2823, T2825: the words a crash left, saved at launch or offered under their field. */

const device = vi.hoisted(() => ({
  edits: undefined as unknown,
  copies: [] as unknown[],
  asked: 0,
}));

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => {
    device.asked += 1;
    if (device.edits === undefined) throw new Error("no database");
    return device.edits;
  },
  getUnfinishedTexts: () => ({
    leftovers: async () => [...device.copies],
    drop: (copy: unknown) => {
      device.copies = device.copies.filter((other) => other !== copy);
    },
  }),
}));

const copyOf = (id: string, more: Partial<UnfinishedText> = {}): UnfinishedText => ({
  owner: { kind: "souvenir", id },
  field: "body",
  tab: "closed",
  text: "Il pleuvait",
  from: textFingerprint(""),
  at: 1,
  refused: false,
  ...more,
});

beforeEach(() => {
  vi.resetModules();
  Object.assign(device, { edits: undefined, copies: [], asked: 0 });
});

describe("at launch", () => {
  it("saves once, whoever asks first, and gives the last text once for the toast", async () => {
    const world = editWorld();
    const [first, second] = await Promise.all([
      world.souvenirs.createSouvenir({ title: "Un", occurredOn: TODAY }),
      world.souvenirs.createSouvenir({ title: "Deux", occurredOn: TODAY }),
    ]);
    device.edits = world.edits;
    device.copies = [copyOf(first.id, { at: 1 }), copyOf(second.id, { at: 2 })];
    const { recoverOnce, takeLastRecovered } = await import("@/components/direct-edit/found-words");

    const offered = recoverOnce();
    const last = await takeLastRecovered();
    await offered;
    expect(device.asked).toBe(1);
    expect(last!.ref.owner.id).toBe(second.id);
    expect((await world.souvenirs.getSouvenir(first.id))!.body).toBe("Il pleuvait");
    expect(device.copies).toEqual([]);
    expect(await takeLastRecovered()).toBeUndefined();

    await world.edits.undo(last!.undo);
    expect((await world.souvenirs.getSouvenir(second.id))!.body).toBeNull();
  });

  it("leaves the words to their page when nothing can be saved", async () => {
    device.copies = [copyOf("s1")];
    const { takeLastRecovered } = await import("@/components/direct-edit/found-words");
    expect(await takeLastRecovered()).toBeUndefined();
    expect(device.copies).toHaveLength(1);
  });
});

describe("under a field", () => {
  it("offers its own words, the last typed first, and no blank", async () => {
    const { foundFor, stillThere } = await import("@/components/direct-edit/found-words");
    const [old, recent] = [copyOf("s1", { at: 1 }), copyOf("s1", { at: 5, tab: "other" })];
    const copies = [
      old,
      copyOf("s2"),
      copyOf("s1", { field: "title" }),
      copyOf("s1", { text: "  ", at: 9 }),
      recent,
    ];
    const found = foundFor({ owner: { kind: "souvenir", id: "s1" }, field: "body" }, copies);
    expect(found).toEqual([recent, old]);
    // Words refused since then in the open field aren't added; those taken elsewhere go.
    expect(stillThere(found, [old, copyOf("s1", { at: 7, refused: true })])).toEqual([old]);
  });

  it("says « Tu avais commencé à écrire ici. », « Reprendre », « Oublier »", async () => {
    const { OfferLine } = await import("@/components/direct-edit/unfinished-offer");
    const html = renderToStaticMarkup(createElement(OfferLine, { onResume() {}, onForget() {} }));
    expect(html).toContain("Tu avais commencé à écrire ici.");
    expect(html).toMatch(/data-testid="edit-found-resume"[^>]*>Reprendre<\/button>/u);
    expect(html).toMatch(/data-testid="edit-found-forget"[^>]*>Oublier<\/button>/u);
  });
});
