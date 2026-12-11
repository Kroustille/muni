import { describe, expect, it } from "vitest";

import { createIdeaUseCases, type IdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases, type ItemUseCases } from "@/application/items";
import { createSyncEngine, type SyncEngine } from "@/application/sync/engine";
import { ideaTitleFromText } from "@/domain/ideas/idea-text";
import { wireToItem } from "@/domain/item";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { InMemoryRemoteStore } from "../../helpers/in-memory-remote-store";
import { FIXED_NOW } from "./fixtures";

/**
 * 021 SC-005 (property test): two devices edit one idea's text from a common base, in every
 * interleaving of edits and syncs. After convergence, both devices and the server hold the same
 * text, and its title is always the title derived from that text.
 */

type Device = {
  name: string;
  items: ItemUseCases;
  ideas: IdeaUseCases;
  engine: SyncEngine;
  setClock(ms: number): void;
};

function device(name: string, remote: InMemoryRemoteStore, counter: { n: number }): Device {
  const repository = new InMemoryItemRepository();
  let clock = FIXED_NOW;
  const items = createItemUseCases({
    repository,
    idGenerator: {
      newId: () => `00000021-0000-4000-8000-${String((counter.n += 1)).padStart(12, "0")}`,
    },
    now: () => clock,
  });
  void repository.meta.set("deviceId", name);
  const engine = createSyncEngine({
    repository,
    remote,
    items,
    pullLimit: 100,
    now: () => clock,
    sleep: async () => undefined,
  });
  return {
    name,
    items,
    ideas: createIdeaUseCases({ items }),
    engine,
    setClock: (ms) => (clock = ms),
  };
}

type Op = { device: "a" | "b"; kind: "edit" | "sync" };

/** Every order of A's [edit, sync] and B's [edit, sync] that keeps each device's own order. */
function interleavings(): Op[][] {
  const a: Op[] = [
    { device: "a", kind: "edit" },
    { device: "a", kind: "sync" },
  ];
  const b: Op[] = [
    { device: "b", kind: "edit" },
    { device: "b", kind: "sync" },
  ];
  const out: Op[][] = [];
  const walk = (i: number, j: number, acc: Op[]) => {
    if (i === a.length && j === b.length) out.push(acc);
    if (i < a.length) walk(i + 1, j, [...acc, a[i]!]);
    if (j < b.length) walk(i, j + 1, [...acc, b[j]!]);
  };
  walk(0, 0, []);
  return out;
}

const BASE = "Base de l'idée\nle corps commun";
/** Each device either rewrites the first line, or only the body (its title is then unchanged). */
const EDITS = {
  a: { title: "Titre de A\nle corps commun", body: "Base de l'idée\ncorps de A" },
  b: { title: "Titre de B\nle corps commun", body: "Base de l'idée\ncorps de B" },
} as const;

const cases = interleavings().flatMap((ops) =>
  (["title", "body"] as const).flatMap((editA) =>
    (["title", "body"] as const).flatMap((editB) =>
      (["a", "b"] as const).map((later) => ({ ops, editA, editB, later })),
    ),
  ),
);

describe("concurrent text edits of one idea (SC-005)", () => {
  it("covers every interleaving", () => {
    expect(interleavings()).toHaveLength(6);
    expect(cases).toHaveLength(48);
  });

  it.each(cases.map((testCase, index) => [index, testCase] as const))(
    "case %i converges on a title derived from the text",
    async (_index, { ops, editA, editB, later }) => {
      const remote = new InMemoryRemoteStore();
      const counter = { n: 0 };
      const a = device("device-a", remote, counter);
      const b = device("device-b", remote, counter);
      const idea = await a.ideas.createIdea({ text: BASE });
      await a.engine.run();
      await b.engine.run();

      // The later editor writes one minute after the other, whatever the order of the ops.
      a.setClock(FIXED_NOW + (later === "a" ? 120_000 : 60_000));
      b.setClock(FIXED_NOW + (later === "b" ? 120_000 : 60_000));
      const devices = { a, b };
      for (const op of ops) {
        const target = devices[op.device];
        if (op.kind === "sync") await target.engine.run();
        else {
          const text = op.device === "a" ? EDITS.a[editA] : EDITS.b[editB];
          await target.ideas.updateIdeaText(idea.id, text);
        }
      }
      // Converge.
      await a.engine.run();
      await b.engine.run();
      await a.engine.run();

      const onA = (await a.items.getItem(idea.id))!;
      const onB = (await b.items.getItem(idea.id))!;
      const onServer = wireToItem(remote.snapshot().find((row) => row.id === idea.id)!);
      const expectedText = later === "a" ? EDITS.a[editA] : EDITS.b[editB];
      for (const copy of [onA, onB, onServer]) {
        expect(copy.notes).toBe(expectedText);
        expect(copy.title).toBe(ideaTitleFromText(copy.notes!));
      }
      expect(onA.fieldsUpdatedAt).toEqual(onB.fieldsUpdatedAt);
    },
  );
});
