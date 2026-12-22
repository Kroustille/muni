import { describe, expect, it, vi } from "vitest";

import {
  caretOffset,
  coveredBy,
  createLanding,
  endsTyping,
  fieldLabel,
  insertsLineBreak,
  LANDING_MS,
  leavesOnFocusOut,
  leavesOnPointerUp,
  mirrored,
  movedAway,
  onOneLine,
  opensOnClick,
} from "@/components/direct-edit/direct-text-logic";

/** 028 T2819: the rules of a text edited in place (plan § Text editing in place). */

describe("opensOnClick", () => {
  const click = { selected: false, selectedAtStart: false, moved: false, onLink: false };

  it("opens on a plain click", () => {
    expect(opensOnClick(click)).toBe(true);
  });

  it.each([
    ["words are selected", { selected: true }],
    ["words were selected when the finger went down", { selectedAtStart: true }],
    ["the finger moved", { moved: true }],
    ["it lands on a link", { onLink: true }],
  ])("stays closed when %s", (_case, over) => {
    expect(opensOnClick({ ...click, ...over })).toBe(false);
  });
});

describe("movedAway", () => {
  it("forgives a finger that trembles", () => {
    expect(movedAway({ x: 10, y: 10 }, { x: 14, y: 13 })).toBe(false);
    expect(movedAway({ x: 10, y: 10 }, { x: 10, y: 40 })).toBe(true);
  });
});

describe("caretOffset", () => {
  const words = [{ length: 12, words: true }];

  it("is the offset of the point in the words", () => {
    expect(caretOffset(words, { piece: 0, offset: 5 })).toBe(5);
  });

  it("goes to the end when the browser finds no point", () => {
    expect(caretOffset(words, null)).toBe(12);
  });

  it("leaves out what is drawn around the words", () => {
    const quoted = [
      { length: 2, words: false },
      { length: 12, words: true },
      { length: 2, words: false },
    ];
    expect(caretOffset(quoted, { piece: 0, offset: 1 })).toBe(0);
    expect(caretOffset(quoted, { piece: 1, offset: 5 })).toBe(5);
    expect(caretOffset(quoted, { piece: 2, offset: 1 })).toBe(12);
  });

  it("never goes past the words", () => {
    expect(caretOffset(words, { piece: 0, offset: 40 })).toBe(12);
    expect(caretOffset([], null)).toBe(0);
  });
});

describe("leavesOnFocusOut", () => {
  const away = {
    toInside: false,
    toKeepsTyping: false,
    pointerInside: false,
    pointerKeepsTyping: false,
    windowLeft: false,
  };

  it("leaves when the focus goes elsewhere, or nowhere", () => {
    expect(leavesOnFocusOut(away)).toBe("leave");
  });

  it("stays when the focus moves inside a pair", () => {
    expect(leavesOnFocusOut({ ...away, toInside: true })).toBe("stay");
  });

  it("stays when the pointer goes down inside the field without taking the focus", () => {
    expect(leavesOnFocusOut({ ...away, pointerInside: true })).toBe("stay");
  });

  it("stays when « Annuler » is touched in the toast", () => {
    expect(leavesOnFocusOut({ ...away, toKeepsTyping: true })).toBe("stay");
    expect(leavesOnFocusOut({ ...away, pointerKeepsTyping: true })).toBe("stay");
  });

  it("only saves when the whole window loses the focus", () => {
    expect(leavesOnFocusOut({ ...away, windowLeft: true })).toBe("checkpoint");
  });
});

describe("leavesOnPointerUp", () => {
  const up = { inside: false, keepsTyping: false, moved: false };

  it("leaves on a tap on empty ground", () => {
    expect(leavesOnPointerUp(up)).toBe(true);
  });

  it("stays after a scroll, inside the field and on the toast", () => {
    expect(leavesOnPointerUp({ ...up, moved: true })).toBe(false);
    expect(leavesOnPointerUp({ ...up, inside: true })).toBe(false);
    expect(leavesOnPointerUp({ ...up, keepsTyping: true })).toBe(false);
  });
});

describe("createLanding: the field folds once the tap has landed", () => {
  function setup(pressed = true) {
    const landed = vi.fn();
    const timers: { ms: number; run: () => void }[] = [];
    const stop = vi.fn();
    const landing = createLanding({
      pressed,
      after: (ms, run) => {
        timers.push({ ms, run });
        return stop;
      },
      landed,
    });
    return { landing, landed, timers, stop };
  }

  it("waits for the click", () => {
    const { landing, landed } = setup();
    landing.released();
    expect(landed).not.toHaveBeenCalled();
    landing.clicked();
    expect(landed).toHaveBeenCalledOnce();
  });

  it("folds when the pointer is cancelled", () => {
    const { landing, landed } = setup();
    landing.cancelled();
    expect(landed).toHaveBeenCalledOnce();
  });

  it("folds 400 ms after the finger is up, when no click comes", () => {
    const { landing, landed, timers } = setup();
    expect(timers).toHaveLength(0); // the finger may stay down longer than that
    landing.released();
    expect(timers.map((timer) => timer.ms)).toEqual([LANDING_MS]);
    expect(LANDING_MS).toBe(400);
    timers[0].run();
    expect(landed).toHaveBeenCalledOnce();
  });

  it("counts at once when the finger is already up", () => {
    expect(setup(false).timers).toHaveLength(1);
  });

  it("folds once", () => {
    const { landing, landed, stop } = setup(false);
    landing.clicked();
    landing.cancelled();
    landing.released();
    expect(landed).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
  });
});

describe("the keyboard", () => {
  const press = { key: "Enter", isComposing: false, keyCode: 13 };

  it("Return ends a one-line text, and adds a line to a long one", () => {
    expect(endsTyping(press, "one")).toBe(true);
    expect(endsTyping(press, "many")).toBe(false);
  });

  it("Échap ends both", () => {
    expect(endsTyping({ ...press, key: "Escape", keyCode: 27 }, "one")).toBe(true);
    expect(endsTyping({ ...press, key: "Escape", keyCode: 27 }, "many")).toBe(true);
  });

  it("does nothing during composition", () => {
    expect(endsTyping({ ...press, isComposing: true }, "one")).toBe(false);
    expect(endsTyping({ ...press, keyCode: 229 }, "one")).toBe(false);
    expect(endsTyping({ key: "Escape", keyCode: 27, isComposing: true }, "many")).toBe(false);
  });

  it("other keys type", () => {
    expect(endsTyping({ ...press, key: "a", keyCode: 65 }, "one")).toBe(false);
  });

  it("reads Android's Return, which has no key", () => {
    expect(insertsLineBreak({ inputType: "insertLineBreak", isComposing: false })).toBe(true);
    expect(insertsLineBreak({ inputType: "insertParagraph", isComposing: false })).toBe(true);
    expect(insertsLineBreak({ inputType: "insertText", isComposing: false })).toBe(false);
    expect(insertsLineBreak({ inputType: "insertLineBreak", isComposing: true })).toBe(false);
  });
});

describe("the words", () => {
  it("turns a pasted line break into a space on one line", () => {
    expect(onOneLine("Dîner\nchez Léa")).toBe("Dîner chez Léa");
    expect(onOneLine("Dîner\r\n\r\nchez Léa")).toBe("Dîner chez Léa");
    expect(onOneLine("Dîner  chez Léa ")).toBe("Dîner  chez Léa ");
  });

  it("gives the last empty line its height", () => {
    expect(mirrored("Un soir")).toBe("Un soir");
    expect(mirrored("Un soir\n")).toBe("Un soir\n\u200b");
    expect(mirrored("")).toBe("\u200b");
  });

  it("names the field without its article", () => {
    expect(fieldLabel("le titre")).toBe("Titre");
    expect(fieldLabel("les impressions")).toBe("Impressions");
    expect(fieldLabel("l'auteur")).toBe("Auteur");
    expect(fieldLabel("l’auteur")).toBe("Auteur");
    expect(fieldLabel("la variété")).toBe("Variété");
  });
});

describe("coveredBy: one scroll at most, only when the caret's line is hidden", () => {
  const band = { top: 0, height: 400 };

  it("doesn't move a line in sight", () => {
    expect(coveredBy({ top: 100, bottom: 124 }, band, 16)).toBe(0);
  });

  it("scrolls by what the keyboard covers", () => {
    expect(coveredBy({ top: 500, bottom: 524 }, band, 16)).toBe(140);
  });

  it("scrolls back up to a line above the band", () => {
    expect(coveredBy({ top: 20, bottom: 44 }, { top: 60, height: 400 }, 16)).toBe(-56);
  });
});
