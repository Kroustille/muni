import { describe, expect, it, vi } from "vitest";

import { textFingerprint, type TextRules } from "@/application/direct-edit/text-rules";
import { createTextSession } from "@/application/direct-edit/text-session";
import {
  EditTargetGoneError,
  type AppliedEdit,
  type FieldRef,
} from "@/application/direct-edit/types";
import type { UnfinishedTexts } from "@/application/direct-edit/unfinished-texts";

const TITLE: TextRules = { required: true, max: 20, lines: "one" };
const BODY: TextRules = { required: false, max: 40, lines: "many" };

/** One stored field, saved as the use cases do it: nothing is written when nothing changes. */
function open(options: { stored?: string; rules?: TextRules; resumed?: string } = {}) {
  const field = options.rules === BODY ? "body" : "title";
  const ref: FieldRef = { owner: { kind: "souvenir", id: "s1" }, field };
  const state = {
    stored: options.stored ?? "Dîner",
    copy: null as { text: string; from: string; refused: boolean } | null,
    writes: 0,
    flushes: 0,
    fail: null as unknown,
    gate: null as Promise<void> | null,
  };
  const unfinished: UnfinishedTexts = {
    keep: (_ref, text, from, copyOptions) => {
      state.copy = { text, from, refused: copyOptions?.refused ?? false };
    },
    flush: () => {
      state.flushes += 1;
    },
    forget: (_ref, { text } = {}) => {
      if (text === undefined || state.copy?.text === text) state.copy = null;
    },
    leftovers: async () => [],
    drop: () => undefined,
    close: () => undefined,
  };
  const save = vi.fn(async (value: string | null): Promise<AppliedEdit | null> => {
    if (state.gate !== null) await state.gate;
    if (state.fail !== null) throw state.fail;
    if ((value ?? "") === state.stored) return null;
    const before = { [field]: state.stored === "" ? null : state.stored };
    state.stored = value ?? "";
    state.writes += 1;
    return { before, undo: [{ kind: "fields", owner: ref.owner, values: before }] };
  });
  const session = createTextSession({
    ref,
    stored: state.stored,
    rules: options.rules ?? TITLE,
    resumed: options.resumed,
    unfinished,
    save,
  });
  const undoing = (value: string | null) => [
    { kind: "fields", owner: ref.owner, values: { [field]: value } },
  ];
  return { session, state, save, undoing };
}

describe("leaving a text", () => {
  it("writes nothing when nothing was typed, or only spaces", async () => {
    const untouched = open();
    expect(await untouched.session.leave()).toEqual({ kind: "unchanged" });
    const spaces = open();
    spaces.session.type(" Dîner ");
    expect(await spaces.session.leave()).toEqual({ kind: "unchanged" });
    expect(untouched.save).not.toHaveBeenCalled();
    expect(spaces.save).not.toHaveBeenCalled();
    expect(spaces.state.copy).toBeNull();
  });

  it("saves the trimmed words, and undo holds the text they replaced", async () => {
    const { session, state, undoing } = open();
    session.type("Dîner chez Léa ");
    expect(session.touched).toBe(true);
    expect(await session.leave()).toEqual({
      kind: "saved",
      value: "Dîner chez Léa",
      undo: undoing("Dîner"),
      elsewhere: false,
    });
    expect(state.stored).toBe("Dîner chez Léa");
    expect(state.copy).toBeNull();
  });

  it("empties a text that may be empty", async () => {
    const { session, undoing } = open({ rules: BODY });
    session.type("  ");
    expect(await session.leave()).toMatchObject({
      kind: "saved",
      value: null,
      undo: undoing("Dîner"),
    });
  });

  it("brings the previous text back when it is required", async () => {
    const { session, state, save } = open();
    session.type("");
    expect(await session.leave()).toEqual({ kind: "restored" });
    expect(session.text).toBe("Dîner");
    expect(save).not.toHaveBeenCalled();
    expect(state.copy).toBeNull();
  });

  it("keeps a text too long whole, open and copied, then saves it once shortened", async () => {
    const { session, state, save } = open();
    const long = "a".repeat(21);
    session.type(long);
    expect(await session.leave()).toEqual({ kind: "kept", reason: "too_long" });
    expect(session.text).toBe(long);
    expect(save).not.toHaveBeenCalled();
    expect(state.copy).toEqual({ text: long, from: textFingerprint("Dîner"), refused: true });

    session.type("a".repeat(20));
    expect(state.copy?.refused).toBe(false);
    expect(await session.leave()).toMatchObject({ kind: "saved", value: "a".repeat(20) });
  });

  it("keeps the words of a failed save, and leaving again retries", async () => {
    const { session, state } = open();
    const error = new Error("quota");
    state.fail = error;
    session.type("Dîner chez Léa");
    expect(await session.leave()).toEqual({ kind: "kept", reason: "failed", error });
    expect(state.copy).toMatchObject({ text: "Dîner chez Léa", refused: true });

    state.fail = null;
    expect(await session.leave()).toMatchObject({ kind: "saved", value: "Dîner chez Léa" });
    expect(state.copy).toBeNull();
  });

  it("says when the thing was deleted meanwhile, words kept", async () => {
    const { session, state } = open();
    state.fail = new EditTargetGoneError();
    session.type("Dîner chez Léa");
    expect(await session.leave()).toMatchObject({ kind: "kept", reason: "gone" });
    expect(session.text).toBe("Dîner chez Léa");
    expect(state.copy).toMatchObject({ text: "Dîner chez Léa", refused: true });
  });

  it("writes once when it is left twice", async () => {
    const { session, state } = open();
    session.type("Dîner chez Léa");
    const [first, second] = await Promise.all([session.leave(), session.leave()]);
    expect(second).toBe(first);
    expect(await session.leave()).toBe(first);
    expect(state.writes).toBe(1);
  });

  it("starts the save at once: a page that closes does not wait", () => {
    const { session, save, state } = open();
    session.type("Dîner chez Léa");
    void session.leave();
    expect(state.flushes).toBe(1);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("saves too the words typed while it was saving", async () => {
    const { session, state, undoing } = open();
    session.type("Dîner chez");
    const leaving = session.leave();
    session.type("Dîner chez Léa");
    expect(await leaving).toMatchObject({
      kind: "saved",
      value: "Dîner chez Léa",
      undo: undoing("Dîner"),
      elsewhere: false,
    });
    expect(state.stored).toBe("Dîner chez Léa");
    expect(state.copy).toBeNull();
  });

  it("saves words typed after it was left, when it is left again", async () => {
    const { session, state, undoing } = open();
    session.type("Dîner chez");
    await session.leave();
    session.type("Dîner chez Léa");
    expect(state.copy?.text).toBe("Dîner chez Léa");
    expect(await session.leave()).toMatchObject({ kind: "saved", undo: undoing("Dîner") });
    expect(state.stored).toBe("Dîner chez Léa");
  });

  it("removes the copy only once the save has finished", async () => {
    const { session, state } = open();
    let release = () => {};
    state.gate = new Promise((resolve) => (release = resolve));
    session.type("Dîner chez Léa");
    const leaving = session.leave();
    await Promise.resolve();
    expect(state.copy?.text).toBe("Dîner chez Léa");
    release();
    await leaving;
    expect(state.copy).toBeNull();
  });
});

describe("another version meanwhile", () => {
  it("follows the stored text until the first key, then no more", async () => {
    const { session } = open();
    session.follow("Souper");
    expect(session.text).toBe("Souper");
    expect(session.touched).toBe(false);
    session.type("Souper chez Léa");
    session.follow("Brunch");
    expect(session.text).toBe("Souper chez Léa");
  });

  it("saves over it, and undo brings that other version back", async () => {
    const { session, state, undoing } = open();
    session.type("Dîner chez Léa");
    state.stored = "Brunch";
    session.follow("Brunch");
    expect(await session.leave()).toEqual({
      kind: "saved",
      value: "Dîner chez Léa",
      undo: undoing("Brunch"),
      elsewhere: true,
    });
  });

  it("writes nothing when the other version holds the same words", async () => {
    const { session, state } = open();
    session.type("Brunch");
    state.stored = "Brunch";
    expect(await session.leave()).toEqual({ kind: "unchanged" });
    expect(state.writes).toBe(0);
    expect(state.copy).toBeNull();
  });

  it("leaves it alone when what was typed was taken back", async () => {
    const { session, state, save } = open();
    session.type("Dîner c");
    state.stored = "Brunch";
    session.type("Dîner");
    expect(await session.leave()).toEqual({ kind: "unchanged" });
    expect(save).not.toHaveBeenCalled();
  });
});

describe("the app in the background", () => {
  it("saves and stays open; undo returns to the text from before the typing", async () => {
    const { session, state, undoing } = open();
    session.type("Dîner chez");
    await session.checkpoint();
    expect(state.stored).toBe("Dîner chez");
    expect(state.copy).toBeNull();
    session.type("Dîner chez Léa");
    expect(state.copy?.from).toBe(textFingerprint("Dîner chez"));
    expect(await session.leave()).toEqual({
      kind: "saved",
      value: "Dîner chez Léa",
      undo: undoing("Dîner"),
      elsewhere: false,
    });
  });

  it("still says what it saved when nothing more was typed", async () => {
    const { session, state, undoing } = open();
    session.type("Dîner chez Léa");
    await session.checkpoint();
    await session.checkpoint();
    expect(await session.leave()).toMatchObject({ kind: "saved", undo: undoing("Dîner") });
    expect(state.writes).toBe(1);
  });

  it("undoes to the other version, received before or after it", async () => {
    const before = open();
    before.session.type("Dîner chez");
    before.state.stored = "Brunch";
    await before.session.checkpoint();
    before.session.type("Dîner chez Léa");
    const after = open();
    after.session.type("Dîner chez Léa");
    await after.session.checkpoint();
    after.state.stored = "Brunch";
    for (const { session, undoing } of [before, after]) {
      expect(await session.leave()).toMatchObject({
        kind: "saved",
        value: "Dîner chez Léa",
        undo: undoing("Brunch"),
        elsewhere: true,
      });
    }
  });

  it("is waited for when the field is left meanwhile", async () => {
    const { session, state, undoing } = open();
    let release = () => {};
    state.gate = new Promise((resolve) => (release = resolve));
    session.type("Dîner chez");
    const checkpoint = session.checkpoint();
    session.type("Dîner chez Léa");
    const leaving = session.leave();
    release();
    await checkpoint;
    expect(await leaving).toMatchObject({ kind: "saved", undo: undoing("Dîner") });
    expect(state.stored).toBe("Dîner chez Léa");
    expect(state.copy).toBeNull();
  });

  it("keeps a copy of the words typed while it was saving, from the text it saved", async () => {
    const { session, state } = open();
    let release = () => {};
    state.gate = new Promise((resolve) => (release = resolve));
    session.type("Dîner chez");
    const checkpoint = session.checkpoint();
    session.type("Dîner chez Léa");
    release();
    await checkpoint;
    expect(state.copy).toEqual({
      text: "Dîner chez Léa",
      from: textFingerprint("Dîner chez"),
      refused: false,
    });
  });

  it("saves nothing that can't be saved, and fails in silence until the field is left", async () => {
    const { session, state, save } = open();
    session.type("");
    await session.checkpoint();
    session.type("a".repeat(21));
    await session.checkpoint();
    expect(save).not.toHaveBeenCalled();
    session.type("Dîner chez Léa");
    state.fail = new Error("quota");
    await session.checkpoint();
    expect(state.copy).toMatchObject({ text: "Dîner chez Léa", refused: false });
    expect(await session.leave()).toMatchObject({ kind: "kept", reason: "failed" });
  });

  it("ends as unchanged when the typing was taken back after it", async () => {
    const { session, state } = open();
    session.type("Dîner chez Léa");
    await session.checkpoint();
    session.type("Dîner");
    expect(await session.leave()).toEqual({ kind: "unchanged" });
    expect(state.stored).toBe("Dîner");
  });

  it("brings back the text from before the typing when a required one is emptied after it", async () => {
    const { session, state } = open();
    session.type("D");
    await session.checkpoint();
    session.type("");
    state.fail = new Error("quota");
    expect(await session.leave()).toMatchObject({ kind: "kept", reason: "failed" });
    expect(session.text).toBe("");
    state.fail = null;
    expect(await session.leave()).toEqual({ kind: "restored" });
    expect(session.text).toBe("Dîner");
    expect(state.stored).toBe("Dîner");
    expect(state.copy).toBeNull();
  });
});

describe("taking words back or up again", () => {
  it("reverts to the previous text and forgets the copy", async () => {
    const { session, state } = open();
    session.type("a".repeat(21));
    await session.leave();
    session.revert();
    expect(session.text).toBe("Dîner");
    expect(session.touched).toBe(false);
    expect(state.copy).toBeNull();
    expect(await session.leave()).toEqual({ kind: "unchanged" });
  });

  it("reverts to the version received meanwhile", () => {
    const { session } = open();
    session.type("Dîner chez Léa");
    session.follow("Brunch");
    session.revert();
    expect(session.text).toBe("Brunch");
  });

  it("reverts what a checkpoint saved, on leaving", async () => {
    const { session, state } = open();
    session.type("Dîner chez Léa");
    await session.checkpoint();
    session.revert();
    expect(session.text).toBe("Dîner");
    expect(await session.leave()).toEqual({ kind: "unchanged" });
    expect(state.stored).toBe("Dîner");
  });

  it("reverts what a checkpoint is still saving", async () => {
    const { session, state } = open();
    session.type("Dîner chez Léa");
    const checkpoint = session.checkpoint();
    session.revert();
    await checkpoint;
    session.follow("Dîner chez Léa");
    expect(session.text).toBe("Dîner");
    expect(await session.leave()).toEqual({ kind: "unchanged" });
    expect(state.stored).toBe("Dîner");
  });

  it("counts words found again as typed: copied at once, saved on leaving", async () => {
    const { session, state, undoing } = open({ resumed: "Dîner chez Léa" });
    expect(session).toMatchObject({ text: "Dîner chez Léa", touched: true });
    expect(state.copy).toMatchObject({ text: "Dîner chez Léa", from: textFingerprint("Dîner") });
    expect(state.flushes).toBe(1);
    expect(await session.leave()).toMatchObject({ kind: "saved", undo: undoing("Dîner") });
  });
});

describe("the page going before the save has said it", () => {
  it("offers the text from before the typing, until the words are left as they were", async () => {
    const { session, undoing } = open();
    expect(session.undoIfGone()).toBeNull();
    session.type("Dîner chez Léa");
    expect(session.undoIfGone()).toEqual(undoing("Dîner"));
    session.type(" Dîner ");
    expect(session.undoIfGone()).toBeNull();
  });

  it("offers it while the save runs, and once it has ended without a toast", async () => {
    const { session, state, undoing } = open();
    let finish = () => {};
    state.gate = new Promise((resolve) => (finish = resolve));
    session.type("Dîner chez Léa");
    const leaving = session.leave();
    // The page read the new text back before the save told it here.
    session.follow("Dîner chez Léa");
    expect(session.undoIfGone()).toEqual(undoing("Dîner"));
    finish();
    await leaving;
    expect(session.undoIfGone()).toEqual(undoing("Dîner"));
  });

  it("offers the version another device brought meanwhile, also after a checkpoint", async () => {
    const { session, undoing } = open();
    session.type("Dîner chez Léa");
    await session.checkpoint();
    expect(session.undoIfGone()).toEqual(undoing("Dîner"));
    session.type("Dîner avec Tom");
    session.follow("Souper");
    expect(session.undoIfGone()).toEqual(undoing("Souper"));
  });

  it("offers nothing for words that can't be saved, and null for a text that was empty", async () => {
    const refused = open();
    refused.session.type("x".repeat(21));
    expect(refused.session.undoIfGone()).toBeNull();
    const gone = open();
    gone.state.fail = new EditTargetGoneError();
    gone.session.type("Dîner chez Léa");
    await gone.session.leave();
    expect(gone.session.undoIfGone()).toBeNull();
    const added = open({ stored: "", rules: BODY });
    added.session.type("Un bon soir");
    expect(added.session.undoIfGone()).toEqual(added.undoing(null));
  });
});
