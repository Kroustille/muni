/**
 * Drag-to-reorder rules for `SortableList` (024 T2420, plan § UI « Drag »). Pure functions and a
 * small reducer, so the thresholds, the drop target and the announcements are unit-tested;
 * SortableList wires them to Pointer Events, the keyboard and the scroll container.
 *
 * Positions are measured once when a press starts, in the list's own coordinates (`top` from the
 * list's top edge), so they hold while the page scrolls under the finger.
 */

/** Hold time on touch before the row lifts (plan: 300 ms); a scroll moves on before it. */
export const SORT_LONG_PRESS_MS = 300;
/** A finger that moves this much before the long-press is scrolling, not picking up. */
export const SORT_PRESS_TOLERANCE_PX = 8;
/** A mouse drag on the handle starts after this much travel, so a click stays a click. */
export const SORT_MOUSE_THRESHOLD_PX = 4;
/** Band at the top and bottom of the scroll container where the list scrolls by itself. */
export const SORT_AUTO_SCROLL_EDGE_PX = 64;
/** Fastest auto-scroll, in px per frame, reached at the very edge. */
export const SORT_AUTO_SCROLL_MAX_PX = 14;

export type SortSlot = { top: number; height: number };

/** Moves one element of `items` so it ends at `toIndex` (indices in the resulting list). */
export function moveItem<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  const next = items.slice();
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) return next;
  next.splice(clampIndex(toIndex, next.length + 1), 0, moved);
  return next;
}

/**
 * The neighbours `id` lands between once moved to `toIndex`: what a rank between two keys needs
 * (plan: « a drag uses the keys of its drop neighbours »). Missing ends stay undefined.
 */
export function moveNeighbours(
  ids: readonly string[],
  id: string,
  toIndex: number,
): { previousId: string | undefined; nextId: string | undefined } {
  const others = ids.filter((other) => other !== id);
  const index = clampIndex(toIndex, others.length + 1);
  return { previousId: others[index - 1], nextId: others[index] };
}

function clampIndex(index: number, length: number): number {
  return Math.min(Math.max(0, index), Math.max(0, length - 1));
}

/** Room one row takes in the list: its height plus the gap to its neighbour. */
export function slotSpan(slots: readonly SortSlot[], index: number): number {
  const slot = slots[index];
  if (!slot) return 0;
  const first = slots[0]!;
  const second = slots[1];
  const gap = second ? Math.max(0, second.top - first.top - first.height) : 0;
  return slot.height + gap;
}

/** Where the dragged row's top may go: never above the first row nor below the last one. */
export function clampDraggedTop(
  slots: readonly SortSlot[],
  fromIndex: number,
  top: number,
): number {
  const first = slots[0];
  const last = slots.at(-1);
  const dragged = slots[fromIndex];
  if (!first || !last || !dragged) return top;
  const max = last.top + last.height - dragged.height;
  return Math.min(Math.max(top, first.top), Math.max(first.top, max));
}

/**
 * The index the dragged row would take if dropped with its top at `top` (unclamped): it passes
 * every row whose middle its own middle reached. Past the first or last row's middle counts as
 * reaching it, so a taller row still gets to either end.
 */
export function dropIndex(slots: readonly SortSlot[], fromIndex: number, top: number): number {
  const dragged = slots[fromIndex];
  if (!dragged) return fromIndex;
  const middleOf = (slot: SortSlot) => slot.top + slot.height / 2;
  const lowest = middleOf(slots[0]!);
  const highest = middleOf(slots.at(-1)!);
  const middle = Math.min(Math.max(top + dragged.height / 2, lowest), highest);
  let index = fromIndex;
  slots.forEach((slot, i) => {
    if (i < fromIndex && middle <= middleOf(slot)) index -= 1;
    if (i > fromIndex && middle >= middleOf(slot)) index += 1;
  });
  return index;
}

/** The top the dragged row shows at while its target is `toIndex` (keyboard moves). */
export function slotTopFor(slots: readonly SortSlot[], fromIndex: number, toIndex: number): number {
  const from = slots[fromIndex];
  const to = slots[toIndex];
  if (!from || !to) return from?.top ?? 0;
  if (toIndex <= fromIndex) return to.top;
  return to.top + to.height - from.height;
}

/** How far row `index` slides aside to make room while the dragged row aims at `toIndex`. */
export function shiftFor(
  slots: readonly SortSlot[],
  index: number,
  fromIndex: number,
  toIndex: number,
): number {
  if (index === fromIndex) return 0;
  const span = slotSpan(slots, fromIndex);
  if (fromIndex < toIndex && index > fromIndex && index <= toIndex) return -span;
  if (toIndex < fromIndex && index >= toIndex && index < fromIndex) return span;
  return 0;
}

/**
 * Auto-scroll speed (px per frame) for a pointer at `pointerY` inside a container whose visible
 * edges are `top` and `bottom`: negative near the top, positive near the bottom, faster closer to
 * the edge, zero in between.
 */
export function autoScrollSpeed(pointerY: number, top: number, bottom: number): number {
  const edge = Math.min(SORT_AUTO_SCROLL_EDGE_PX, (bottom - top) / 4);
  if (edge <= 0) return 0;
  const fromTop = pointerY - top;
  const fromBottom = bottom - pointerY;
  const ratio = (distance: number) => Math.min(1, Math.max(0, 1 - distance / edge));
  if (fromTop < edge) return -Math.ceil(SORT_AUTO_SCROLL_MAX_PX * ratio(fromTop));
  if (fromBottom < edge) return Math.ceil(SORT_AUTO_SCROLL_MAX_PX * ratio(fromBottom));
  return 0;
}

// --- Drag session -------------------------------------------------------------------------

export type SortDragState =
  | { kind: "idle" }
  | {
      kind: "pressing";
      id: string;
      fromIndex: number;
      pointerId: number;
      touch: boolean;
      startY: number;
      slots: readonly SortSlot[];
    }
  | {
      kind: "dragging";
      id: string;
      fromIndex: number;
      toIndex: number;
      /** `pointer`: follows `pointerY`; `keyboard`: sits in the target slot. */
      via: "pointer" | "keyboard";
      pointerId: number | null;
      startY: number;
      pointerY: number;
      /** How far the scroll container scrolled since the drag started. */
      scrollDelta: number;
      slots: readonly SortSlot[];
    };

export type SortDragEvent =
  | {
      type: "press";
      id: string;
      index: number;
      pointerId: number;
      touch: boolean;
      y: number;
      slots: readonly SortSlot[];
    }
  | { type: "longPress" }
  | { type: "pointerMove"; pointerId: number; y: number }
  | { type: "scroll"; scrollDelta: number }
  | { type: "pointerUp"; pointerId: number }
  | { type: "pointerCancel"; pointerId: number }
  | { type: "keyPickUp"; id: string; index: number; slots: readonly SortSlot[] }
  | { type: "keyMove"; step: -1 | 1 }
  | { type: "keyDrop" }
  | { type: "cancel" };

export type SortAnnouncementKind = "start" | "move" | "drop" | "cancel";

export type SortDragEffects = {
  /** What to say in the live region; `position` is 1-based. */
  announce?: { kind: SortAnnouncementKind; id: string; position: number; total: number };
  /** The one write of a drop that changed the order. */
  commit?: { id: string; toIndex: number };
  /** The row just lifted (scroll locking, auto-scroll and styling start here). */
  started?: boolean;
  /** The session ended, by a drop or a cancel. */
  ended?: boolean;
};

export const SORT_IDLE: SortDragState = { kind: "idle" };

/** The dragged row's top in list coordinates, kept inside the list. */
export function draggedTop(state: Extract<SortDragState, { kind: "dragging" }>): number {
  if (state.via === "keyboard") return slotTopFor(state.slots, state.fromIndex, state.toIndex);
  return clampDraggedTop(state.slots, state.fromIndex, pointerTop(state));
}

/** Where the finger would put the dragged row's top, before keeping it inside the list. */
function pointerTop(state: Extract<SortDragState, { kind: "dragging" }>): number {
  const start = state.slots[state.fromIndex]?.top ?? 0;
  return start + state.pointerY - state.startY + state.scrollDelta;
}

function lift(
  pressing: Extract<SortDragState, { kind: "pressing" }>,
  y: number,
): [SortDragState, SortDragEffects] {
  const total = pressing.slots.length;
  return [
    {
      kind: "dragging",
      id: pressing.id,
      fromIndex: pressing.fromIndex,
      toIndex: pressing.fromIndex,
      via: "pointer",
      pointerId: pressing.pointerId,
      startY: pressing.startY,
      pointerY: y,
      scrollDelta: 0,
      slots: pressing.slots,
    },
    {
      started: true,
      announce: { kind: "start", id: pressing.id, position: pressing.fromIndex + 1, total },
    },
  ];
}

function retarget(
  state: Extract<SortDragState, { kind: "dragging" }>,
): [SortDragState, SortDragEffects] {
  const toIndex =
    state.via === "keyboard"
      ? state.toIndex
      : dropIndex(state.slots, state.fromIndex, pointerTop(state));
  const next = { ...state, toIndex };
  if (toIndex === state.toIndex) return [next, {}];
  return [
    next,
    {
      announce: { kind: "move", id: state.id, position: toIndex + 1, total: state.slots.length },
    },
  ];
}

function drop(
  state: Extract<SortDragState, { kind: "dragging" }>,
): [SortDragState, SortDragEffects] {
  const total = state.slots.length;
  const effects: SortDragEffects = {
    ended: true,
    announce: { kind: "drop", id: state.id, position: state.toIndex + 1, total },
  };
  if (state.toIndex !== state.fromIndex) effects.commit = { id: state.id, toIndex: state.toIndex };
  return [SORT_IDLE, effects];
}

function cancel(state: SortDragState): [SortDragState, SortDragEffects] {
  if (state.kind !== "dragging") return [SORT_IDLE, {}];
  return [
    SORT_IDLE,
    {
      ended: true,
      announce: {
        kind: "cancel",
        id: state.id,
        position: state.fromIndex + 1,
        total: state.slots.length,
      },
    },
  ];
}

/**
 * One step of a drag session. Touch: press, hold `SORT_LONG_PRESS_MS` (the component's timer
 * sends `longPress`), then move; moving first lets the page scroll. Mouse: press on the handle
 * and move past `SORT_MOUSE_THRESHOLD_PX`. Keyboard: pick up, step, drop. Releasing or Escape
 * ends it; only a drop that changed the order commits.
 */
export function sortDragReducer(
  state: SortDragState,
  event: SortDragEvent,
): [SortDragState, SortDragEffects] {
  switch (event.type) {
    case "press": {
      if (state.kind !== "idle" || event.slots.length < 2) return [state, {}];
      return [
        {
          kind: "pressing",
          id: event.id,
          fromIndex: event.index,
          pointerId: event.pointerId,
          touch: event.touch,
          startY: event.y,
          slots: event.slots,
        },
        {},
      ];
    }
    case "longPress":
      return state.kind === "pressing" && state.touch ? lift(state, state.startY) : [state, {}];
    case "pointerMove": {
      if (state.kind === "pressing" && state.pointerId === event.pointerId) {
        const travel = Math.abs(event.y - state.startY);
        if (state.touch) return travel >= SORT_PRESS_TOLERANCE_PX ? [SORT_IDLE, {}] : [state, {}];
        return travel >= SORT_MOUSE_THRESHOLD_PX ? lift(state, event.y) : [state, {}];
      }
      if (state.kind === "dragging" && state.pointerId === event.pointerId) {
        return retarget({ ...state, pointerY: event.y });
      }
      return [state, {}];
    }
    case "scroll":
      return state.kind === "dragging" && state.via === "pointer"
        ? retarget({ ...state, scrollDelta: event.scrollDelta })
        : [state, {}];
    case "pointerUp":
      if (state.kind === "pressing" && state.pointerId === event.pointerId) return [SORT_IDLE, {}];
      if (state.kind === "dragging" && state.pointerId === event.pointerId) return drop(state);
      return [state, {}];
    case "pointerCancel":
      if (
        (state.kind === "pressing" || state.kind === "dragging") &&
        state.pointerId === event.pointerId
      ) {
        return cancel(state);
      }
      return [state, {}];
    case "keyPickUp": {
      if (state.kind !== "idle" || event.slots.length < 2) return [state, {}];
      return [
        {
          kind: "dragging",
          id: event.id,
          fromIndex: event.index,
          toIndex: event.index,
          via: "keyboard",
          pointerId: null,
          startY: 0,
          pointerY: 0,
          scrollDelta: 0,
          slots: event.slots,
        },
        {
          started: true,
          announce: {
            kind: "start",
            id: event.id,
            position: event.index + 1,
            total: event.slots.length,
          },
        },
      ];
    }
    case "keyMove": {
      if (state.kind !== "dragging" || state.via !== "keyboard") return [state, {}];
      const toIndex = clampIndex(state.toIndex + event.step, state.slots.length);
      if (toIndex === state.toIndex) return [state, {}];
      return [
        { ...state, toIndex },
        {
          announce: {
            kind: "move",
            id: state.id,
            position: toIndex + 1,
            total: state.slots.length,
          },
        },
      ];
    }
    case "keyDrop":
      return state.kind === "dragging" && state.via === "keyboard" ? drop(state) : [state, {}];
    case "cancel":
      return cancel(state);
  }
}
