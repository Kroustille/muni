import { describe, expect, it } from "vitest";

import {
  createSessionUndoHandoff,
  UNDO_HANDOFF_KEY,
  UNDO_HANDOFF_MAX_AGE_MS,
} from "@/adapters/browser/undo-handoff";
import type { UndoableChange } from "@/application/ports/undo-handoff";

const change: UndoableChange = {
  message: "Titre modifié",
  note: "Ce texte avait aussi changé ailleurs.",
  undo: [
    { kind: "fields", owner: { kind: "souvenir", id: "s1" }, values: { title: "Avant" } },
    { kind: "restore", owner: { kind: "book_quote", id: "q1" } },
    { kind: "remove_if_unused", entity: "person", id: "p1" },
  ],
};

function setup() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
  let now = Date.parse("2026-12-22T10:00:00Z");
  /** Each page builds its own store over the tab's storage. */
  const page = () => createSessionUndoHandoff({ storage: () => storage, now: () => now });
  return { data, page, wait: (ms: number) => (now += ms) };
}

describe("« Annuler » handed to the next page", () => {
  it("is taken once by the next page", () => {
    const { page, data } = setup();
    page().save(change);
    const next = page();
    expect(next.waiting()).toBe(true);
    expect(next.take()).toEqual(change);
    expect(data.size).toBe(0);
    expect(next.waiting()).toBe(false);
    expect(next.take()).toBeNull();
    expect(page().take()).toBeNull();
  });

  it("puts back a value that was missing as missing", () => {
    const { page } = setup();
    page().save({
      message: "Date retirée",
      undo: [
        {
          kind: "fields",
          owner: { kind: "item", id: "b1" },
          values: { finishedOn: undefined, status: "read" },
        },
      ],
    });
    const step = page().take()!.undo[0]!;
    expect(step.kind === "fields" && Object.entries(step.values)).toEqual(
      expect.arrayContaining([
        ["finishedOn", undefined],
        ["status", "read"],
      ]),
    );
  });

  it("is dropped after 30 s", () => {
    const { page, wait, data } = setup();
    page().save(change);
    wait(UNDO_HANDOFF_MAX_AGE_MS);
    expect(page().waiting()).toBe(true);
    wait(1);
    expect(page().waiting()).toBe(false);
    expect(page().take()).toBeNull();
    expect(data.size).toBe(0);
    expect(UNDO_HANDOFF_MAX_AGE_MS).toBe(30_000);
  });

  it("is dropped when the clock went back", () => {
    const { page, wait } = setup();
    page().save(change);
    wait(-60_000);
    expect(page().take()).toBeNull();
  });

  it.each([
    ["not JSON", "{oops"],
    ["another shape", "[]"],
    ["nothing", "null"],
    ["no message", '{"at":AT,"undo":[{"kind":"remove_if_unused","entity":"person","id":"p"}]}'],
    ["no step", '{"at":AT,"message":"x","undo":[]}'],
    ["an unknown step", '{"at":AT,"message":"x","undo":[{"kind":"erase","id":"p"}]}'],
    ["a step without its owner", '{"at":AT,"message":"x","undo":[{"kind":"restore"}]}'],
    [
      "values that aren't an object",
      '{"at":AT,"message":"x","undo":[{"kind":"fields","owner":{"kind":"item","id":"b"},"values":3}]}',
    ],
  ])("is dropped when unreadable: %s", (_, stored) => {
    const { page, data } = setup();
    data.set(UNDO_HANDOFF_KEY, stored.replace("AT", String(Date.parse("2026-12-22T10:00:00Z"))));
    expect(page().waiting()).toBe(false);
    expect(page().take()).toBeNull();
    expect(data.size).toBe(0);
  });

  it("leaves nothing behind at sign-out, even as the page leaves", () => {
    const { page, data } = setup();
    const store = page();
    store.save(change);
    store.close();
    store.save(change);
    expect(data.size).toBe(0);
  });

  it("survives a blocked storage", () => {
    const blocked = createSessionUndoHandoff({
      storage: () => {
        throw new Error("denied");
      },
      now: () => 0,
    });
    blocked.save(change);
    expect(blocked.waiting()).toBe(false);
    expect(blocked.take()).toBeNull();
    blocked.close();
  });
});
