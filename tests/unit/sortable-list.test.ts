import { createElement, type HTMLAttributes } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SortableList, type SortableAnnouncements } from "@/components/ui/SortableList";
import {
  SORT_AUTO_SCROLL_EDGE_PX,
  SORT_AUTO_SCROLL_MAX_PX,
  SORT_IDLE,
  SORT_LONG_PRESS_MS,
  SORT_MOUSE_THRESHOLD_PX,
  SORT_PRESS_TOLERANCE_PX,
  autoScrollSpeed,
  clampDraggedTop,
  draggedTop,
  dropIndex,
  moveItem,
  moveNeighbours,
  shiftFor,
  slotTopFor,
  sortDragReducer,
  type SortDragEffects,
  type SortDragEvent,
  type SortDragState,
  type SortSlot,
} from "@/components/ui/sortable-list-logic";

/** Five 48 px rows with an 8 px gap: tops 0, 56, 112, 168, 224. */
const SLOTS: SortSlot[] = [0, 1, 2, 3, 4].map((i) => ({ top: i * 56, height: 48 }));

function run(events: SortDragEvent[], from: SortDragState = SORT_IDLE) {
  let state = from;
  const effects: SortDragEffects[] = [];
  for (const event of events) {
    const [next, effect] = sortDragReducer(state, event);
    state = next;
    effects.push(effect);
  }
  return { state, effects };
}

const press = (over: Partial<Extract<SortDragEvent, { type: "press" }>> = {}): SortDragEvent => ({
  type: "press",
  id: "b",
  index: 1,
  pointerId: 7,
  touch: true,
  y: 100,
  slots: SLOTS,
  ...over,
});

describe("sortable list: order helpers", () => {
  it("moves one item to its final index", () => {
    expect(moveItem(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b"], 0, 9)).toEqual(["b", "a"]);
  });

  it("gives the drop neighbours a rank needs", () => {
    const ids = ["a", "b", "c", "d"];
    expect(moveNeighbours(ids, "d", 0)).toEqual({ previousId: undefined, nextId: "a" });
    expect(moveNeighbours(ids, "a", 2)).toEqual({ previousId: "c", nextId: "d" });
    expect(moveNeighbours(ids, "b", 3)).toEqual({ previousId: "d", nextId: undefined });
  });
});

describe("sortable list: geometry", () => {
  it("targets the slot whose middle the dragged row crossed", () => {
    // Row 1 (top 56) dragged up past row 0's middle (24): its middle must be above 24.
    expect(dropIndex(SLOTS, 1, 56)).toBe(1);
    expect(dropIndex(SLOTS, 1, 0)).toBe(0);
    expect(dropIndex(SLOTS, 1, 115)).toBe(2);
    expect(dropIndex(SLOTS, 1, 224)).toBe(4);
  });

  it("lets a taller row reach either end of the list", () => {
    const slots: SortSlot[] = [
      { top: 0, height: 48 },
      { top: 56, height: 120 },
      { top: 184, height: 48 },
    ];
    expect(dropIndex(slots, 1, 900)).toBe(2);
    expect(dropIndex(slots, 1, -900)).toBe(0);
    expect(dropIndex(slots, 1, 56)).toBe(1);
  });

  it("keeps the dragged row inside the list", () => {
    expect(clampDraggedTop(SLOTS, 1, -300)).toBe(0);
    expect(clampDraggedTop(SLOTS, 1, 900)).toBe(224);
    expect(clampDraggedTop(SLOTS, 1, 80)).toBe(80);
  });

  it("slides the rows in between by one row and its gap", () => {
    // Row 1 aiming at 3: rows 2 and 3 go up by 56, the others stay.
    expect([0, 1, 2, 3, 4].map((i) => shiftFor(SLOTS, i, 1, 3))).toEqual([0, 0, -56, -56, 0]);
    // Row 3 aiming at 0: rows 0–2 go down.
    expect([0, 1, 2, 3, 4].map((i) => shiftFor(SLOTS, i, 3, 0))).toEqual([56, 56, 56, 0, 0]);
  });

  it("puts a keyboard-moved row in its target slot", () => {
    expect(slotTopFor(SLOTS, 1, 0)).toBe(0);
    expect(slotTopFor(SLOTS, 1, 3)).toBe(168);
    expect(slotTopFor(SLOTS, 1, 1)).toBe(56);
  });

  it("auto-scrolls near the edges only, faster closer to them", () => {
    expect(autoScrollSpeed(400, 0, 800)).toBe(0);
    expect(autoScrollSpeed(0, 0, 800)).toBe(-SORT_AUTO_SCROLL_MAX_PX);
    expect(autoScrollSpeed(800, 0, 800)).toBe(SORT_AUTO_SCROLL_MAX_PX);
    const near = autoScrollSpeed(790, 0, 800);
    const less = autoScrollSpeed(800 - SORT_AUTO_SCROLL_EDGE_PX + 4, 0, 800);
    expect(near).toBeGreaterThan(less);
    expect(less).toBeGreaterThan(0);
    expect(autoScrollSpeed(800 - SORT_AUTO_SCROLL_EDGE_PX - 1, 0, 800)).toBe(0);
  });

  it("keeps a middle band still in a short container", () => {
    expect(autoScrollSpeed(100, 0, 200)).toBe(0);
  });
});

describe("sortable list: drag session", () => {
  it("lifts a touch only after the long-press, then announces the start", () => {
    const { state, effects } = run([press(), { type: "longPress" }]);
    expect(state.kind).toBe("dragging");
    expect(effects[0]).toEqual({});
    expect(effects[1]).toEqual({
      started: true,
      announce: { kind: "start", id: "b", position: 2, total: 5 },
    });
  });

  it("lets a finger that moves before the long-press scroll the page", () => {
    const { state } = run([
      press(),
      { type: "pointerMove", pointerId: 7, y: 100 + SORT_PRESS_TOLERANCE_PX },
      { type: "longPress" },
    ]);
    expect(state).toEqual(SORT_IDLE);
    expect(SORT_LONG_PRESS_MS).toBe(300);
  });

  it("starts a mouse drag on the handle after a few pixels", () => {
    const still = run([press({ touch: false }), { type: "pointerMove", pointerId: 7, y: 101 }]);
    expect(still.state.kind).toBe("pressing");
    const moved = run([
      press({ touch: false }),
      { type: "pointerMove", pointerId: 7, y: 100 + SORT_MOUSE_THRESHOLD_PX },
    ]);
    expect(moved.state.kind).toBe("dragging");
    expect(moved.effects[1]?.started).toBe(true);
  });

  it("ignores a long-press for a mouse and a click without travel", () => {
    expect(run([press({ touch: false }), { type: "longPress" }]).state.kind).toBe("pressing");
    const click = run([press({ touch: false }), { type: "pointerUp", pointerId: 7 }]);
    expect(click.state).toEqual(SORT_IDLE);
    expect(click.effects.some((effect) => effect.commit)).toBe(false);
  });

  it("announces each new position once and commits once on drop", () => {
    const { state, effects } = run([
      press({ y: 100 }),
      { type: "longPress" },
      { type: "pointerMove", pointerId: 7, y: 120 },
      { type: "pointerMove", pointerId: 7, y: 160 },
      { type: "pointerMove", pointerId: 7, y: 165 },
      { type: "pointerMove", pointerId: 7, y: 230 },
      { type: "pointerUp", pointerId: 7 },
    ]);
    expect(state).toEqual(SORT_IDLE);
    const lines = effects.flatMap((effect) => (effect.announce ? [effect.announce] : []));
    expect(lines.map((line) => [line.kind, line.position])).toEqual([
      ["start", 2],
      ["move", 3],
      ["move", 4],
      ["drop", 4],
    ]);
    expect(effects.filter((effect) => effect.commit)).toEqual([
      { ended: true, commit: { id: "b", toIndex: 3 }, announce: lines.at(-1) },
    ]);
  });

  it("does not write when the row is dropped where it was", () => {
    const { effects } = run([
      press(),
      { type: "longPress" },
      { type: "pointerMove", pointerId: 7, y: 130 },
      { type: "pointerMove", pointerId: 7, y: 102 },
      { type: "pointerUp", pointerId: 7 },
    ]);
    const last = effects.at(-1)!;
    expect(last.ended).toBe(true);
    expect(last.commit).toBeUndefined();
    expect(last.announce?.kind).toBe("drop");
  });

  it("follows the auto-scroll: the list moving under a still finger changes the target", () => {
    const { state, effects } = run([
      press(),
      { type: "longPress" },
      { type: "scroll", scrollDelta: 120 },
    ]);
    expect(state.kind === "dragging" && state.toIndex).toBe(3);
    expect(state.kind === "dragging" && draggedTop(state)).toBe(176);
    expect(effects.at(-1)?.announce).toEqual({ kind: "move", id: "b", position: 4, total: 5 });
  });

  it("cancels on Escape or a cancelled pointer, with no write, back to the start position", () => {
    for (const ending of [
      { type: "cancel" },
      { type: "pointerCancel", pointerId: 7 },
    ] satisfies SortDragEvent[]) {
      const { state, effects } = run([
        press(),
        { type: "longPress" },
        { type: "pointerMove", pointerId: 7, y: 230 },
        ending,
      ]);
      expect(state).toEqual(SORT_IDLE);
      expect(effects.at(-1)).toEqual({
        ended: true,
        announce: { kind: "cancel", id: "b", position: 2, total: 5 },
      });
    }
  });

  it("ignores other pointers and a second press while one is under way", () => {
    const { state } = run([
      press(),
      { type: "longPress" },
      { type: "pointerMove", pointerId: 9, y: 400 },
      { type: "pointerUp", pointerId: 9 },
      press({ id: "c", index: 2 }),
    ]);
    expect(state.kind === "dragging" && [state.id, state.toIndex]).toEqual(["b", 1]);
  });

  it("does nothing for a single row", () => {
    expect(run([press({ index: 0, slots: SLOTS.slice(0, 1) })]).state).toEqual(SORT_IDLE);
  });

  it("moves step by step from the keyboard and stops at the ends", () => {
    const { state, effects } = run([
      { type: "keyPickUp", id: "b", index: 1, slots: SLOTS },
      { type: "keyMove", step: -1 },
      { type: "keyMove", step: -1 },
      { type: "keyDrop" },
    ]);
    expect(state).toEqual(SORT_IDLE);
    expect(effects.map((effect) => effect.announce?.kind)).toEqual([
      "start",
      "move",
      undefined,
      "drop",
    ]);
    expect(effects.at(-1)?.commit).toEqual({ id: "b", toIndex: 0 });
  });

  it("keeps pointer moves out of a keyboard move", () => {
    const { state } = run([
      { type: "keyPickUp", id: "b", index: 1, slots: SLOTS },
      { type: "keyMove", step: 1 },
      { type: "scroll", scrollDelta: 500 },
      { type: "pointerUp", pointerId: 7 },
    ]);
    expect(state.kind === "dragging" && state.toIndex).toBe(2);
  });
});

describe("SortableList markup", () => {
  type Idea = { id: string; title: string };
  const ideas: Idea[] = [
    { id: "a", title: "Export CSV" },
    { id: "b", title: "Tri par date" },
  ];
  const lines: SortableAnnouncements = {
    start: (label, position, total) => `Tu as pris ${label}, position ${position} sur ${total}.`,
    move: (label, position, total) => `${label} : position ${position} sur ${total}.`,
    drop: (label, position, total) => `${label} posée en position ${position} sur ${total}.`,
    cancel: (label, position) => `Déplacement annulé, ${label} reste en position ${position}.`,
  };

  function render(instructions?: string) {
    const handles: HTMLAttributes<HTMLElement>[] = [];
    const html = renderToStaticMarkup(
      createElement(SortableList<Idea>, {
        items: ideas,
        getId: (idea) => idea.id,
        getLabel: (idea) => idea.title,
        announcements: lines,
        handleLabel: (label) => `Déplacer ${label}`,
        instructions,
        onMove: () => {},
        className: "flex flex-col gap-2",
        testId: "ideas",
        renderItem: (idea, { handleProps, dragging }) => {
          handles.push(handleProps);
          return createElement(
            "div",
            { "data-dragging": String(dragging) },
            createElement("span", handleProps, "≡"),
            idea.title,
          );
        },
      }),
    );
    return { html, handles };
  }

  it("renders an ordered list of rows with a polite status line", () => {
    const { html } = render();
    expect(html).toMatch(/^<ol class="flex flex-col gap-2" data-testid="ideas">/);
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html).toContain('data-sortable-id="a"');
    expect(html).toContain('<p role="status" class="sr-only"></p>');
    expect(html).toContain('data-dragging="false"');
  });

  it("gives each handle a name, a tab stop and a scroll-friendly touch action", () => {
    const { html, handles } = render();
    expect(handles).toHaveLength(2);
    expect(handles[0]).toMatchObject({
      role: "button",
      tabIndex: 0,
      "aria-label": "Déplacer Export CSV",
    });
    expect(handles[0]?.style).toMatchObject({ touchAction: "manipulation", userSelect: "none" });
    expect(typeof handles[0]?.onPointerDown).toBe("function");
    expect(typeof handles[0]?.onKeyDown).toBe("function");
    expect(html).not.toContain("aria-describedby");
  });

  it("links the keyboard help to every handle when given", () => {
    const { html, handles } = render("Espace pour saisir, flèches pour déplacer.");
    const id = handles[0]?.["aria-describedby"];
    expect(id).toBeTruthy();
    expect(handles[1]?.["aria-describedby"]).toBe(id);
    expect(html).toContain(
      `<span id="${id}" hidden="">Espace pour saisir, flèches pour déplacer.</span>`,
    );
  });
});
