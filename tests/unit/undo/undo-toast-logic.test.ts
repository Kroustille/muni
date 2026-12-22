import { describe, expect, it } from "vitest";

import { createUndoSlot, UNDO_VISIBLE_MS } from "@/components/undo-toast-logic";
import { createFakeClock } from "../celebrations/fake-clock";

function setup() {
  const { clock, advance, pendingTimers } = createFakeClock();
  const slot = createUndoSlot<string>(clock);
  const shown = () => slot.current()?.value ?? null;
  return { slot, shown, advance, pendingTimers };
}

describe("the « Annuler » toast's 5 seconds", () => {
  it("shows a change for 5 s", () => {
    const { slot, shown, advance } = setup();
    expect(shown()).toBeNull();
    slot.show("Titre modifié");
    advance(UNDO_VISIBLE_MS - 1);
    expect(shown()).toBe("Titre modifié");
    advance(1);
    expect(shown()).toBeNull();
    expect(UNDO_VISIBLE_MS).toBe(5_000);
  });

  it.each(["pointer", "focus", "sheet"] as const)(
    "stops counting for the %s, then goes on with the time left",
    (reason) => {
      const { slot, shown, advance } = setup();
      slot.show("Titre modifié");
      advance(3_000);
      slot.setPaused(reason, true);
      advance(60_000);
      expect(shown()).toBe("Titre modifié");
      slot.setPaused(reason, false);
      advance(1_999);
      expect(shown()).toBe("Titre modifié");
      advance(1);
      expect(shown()).toBeNull();
    },
  );

  it("waits for every reason to end", () => {
    const { slot, shown, advance } = setup();
    slot.show("Titre modifié");
    slot.setPaused("pointer", true);
    slot.setPaused("focus", true);
    slot.setPaused("pointer", false);
    advance(60_000);
    expect(shown()).toBe("Titre modifié");
    slot.setPaused("focus", false);
    advance(UNDO_VISIBLE_MS);
    expect(shown()).toBeNull();
  });

  it("gives a whole 5 s after the sheet to a change made behind it", () => {
    const { slot, shown, advance } = setup();
    slot.setPaused("sheet", true);
    slot.show("Personne ajoutée");
    advance(60_000);
    slot.setPaused("sheet", false);
    advance(UNDO_VISIBLE_MS - 1);
    expect(shown()).toBe("Personne ajoutée");
    advance(1);
    expect(shown()).toBeNull();
  });

  it("replaces the older change by the newer, for its own 5 s", () => {
    const { slot, shown, advance, pendingTimers } = setup();
    slot.show("Titre modifié");
    const older = slot.current()!.key;
    advance(4_000);
    slot.show("Titre modifié");
    // A new key: the same words are announced again.
    expect(slot.current()!.key).not.toBe(older);
    expect(pendingTimers()).toBe(1);
    advance(4_999);
    expect(shown()).toBe("Titre modifié");
    advance(1);
    expect(shown()).toBeNull();
  });

  it("forgets the pointer and the focus with the toast that had them, but not the sheet", () => {
    const { slot, shown, advance } = setup();
    slot.show("Titre modifié");
    slot.setPaused("pointer", true);
    slot.setPaused("focus", true);
    slot.end();
    slot.show("Humeur retirée");
    advance(UNDO_VISIBLE_MS);
    expect(shown()).toBeNull();

    slot.show("Titre modifié");
    slot.setPaused("sheet", true);
    slot.end();
    slot.show("Humeur retirée");
    advance(60_000);
    expect(shown()).toBe("Humeur retirée");
  });
});

describe("pressing « Annuler »", () => {
  it("keeps the toast until the change is undone, and undoes it once", async () => {
    const { slot, shown, advance } = setup();
    slot.show("Titre modifié");
    let undone = 0;
    let finish = () => {};
    const undo = () => {
      undone += 1;
      return new Promise<void>((resolve) => (finish = resolve));
    };
    const first = slot.undo(undo);
    const second = slot.undo(undo);
    slot.setPaused("pointer", true);
    slot.setPaused("pointer", false);
    advance(60_000);
    expect(shown()).toBe("Titre modifié");
    expect(undone).toBe(1);
    expect(slot.offered()).toBeNull();
    finish();
    await Promise.all([first, second]);
    expect(shown()).toBeNull();
  });

  it("leaves a change shown meanwhile alone", async () => {
    const { slot, shown, advance } = setup();
    slot.show("Titre modifié");
    await slot.undo(async () => slot.show("Humeur retirée"));
    expect(shown()).toBe("Humeur retirée");
    advance(UNDO_VISIBLE_MS);
    expect(shown()).toBeNull();
  });

  it("offers it again for 5 s when it failed", async () => {
    const { slot, shown, advance } = setup();
    slot.show("Titre modifié");
    const failure = new Error("storage full");
    await expect(
      slot.undo(async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(slot.offered()).toBe("Titre modifié");
    advance(UNDO_VISIBLE_MS - 1);
    expect(shown()).toBe("Titre modifié");
    advance(1);
    expect(shown()).toBeNull();
  });

  it("does nothing without a toast", async () => {
    const { slot } = setup();
    let undone = false;
    await slot.undo(async () => {
      undone = true;
    });
    expect(undone).toBe(false);
  });
});

it("tells its listeners when the toast shows and ends", () => {
  const { slot, shown, advance } = setup();
  const seen: (string | null)[] = [];
  const stop = slot.subscribe(() => seen.push(shown()));
  slot.show("Titre modifié");
  slot.setPaused("pointer", true);
  slot.setPaused("pointer", false);
  advance(UNDO_VISIBLE_MS);
  stop();
  slot.show("Humeur retirée");
  expect(seen).toEqual(["Titre modifié", null]);
});
