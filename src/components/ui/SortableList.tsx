"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import {
  SORT_IDLE,
  SORT_LONG_PRESS_MS,
  autoScrollSpeed,
  draggedTop,
  moveItem,
  shiftFor,
  sortDragReducer,
  type SortAnnouncementKind,
  type SortDragEvent,
  type SortDragState,
  type SortSlot,
} from "@/components/ui/sortable-list-logic";

/** One live-region line per step; `position` is 1-based (« position 2 sur 5 »). */
export type SortableAnnouncement = (label: string, position: number, total: number) => string;

export type SortableAnnouncements = Record<SortableAnnouncementKind, SortableAnnouncement>;
export type SortableAnnouncementKind = SortAnnouncementKind;

export type SortableHandle = {
  /** Spread on the drag handle (a button-like element holding a grip icon). */
  handleProps: HTMLAttributes<HTMLElement>;
  /** This row is the one being moved. */
  dragging: boolean;
};

export type SortableListProps<T> = {
  items: readonly T[];
  getId: (item: T) => string;
  /** The row's name in announcements and in the handle's label. */
  getLabel: (item: T) => string;
  renderItem: (item: T, handle: SortableHandle) => ReactNode;
  /** Called once per drop that changed the order: one write per move. */
  onMove: (id: string, toIndex: number) => void;
  /** French lines for the `role="status"` region (start, move, drop, cancel). */
  announcements: SortableAnnouncements;
  /** The handle's accessible name, e.g. « Déplacer « {titre} » ». */
  handleLabel: (label: string) => string;
  /** Keyboard help read with the handle, e.g. « Espace pour saisir, flèches pour déplacer… ». */
  instructions?: string;
  /** Classes of the `<ol>` (spacing between rows). */
  className?: string;
  /** Classes of each `<li>`. */
  itemClassName?: string;
  testId?: string;
};

type Pending = { base: readonly unknown[]; order: readonly string[] };
type Settle = { id: string; visualTop: number | null; refocus: boolean };
type Session = {
  stop: () => void;
  reducedMotion: boolean;
};

/** A drop's optimistic order holds until `items` changes, or this long at most. */
const PENDING_MAX_MS = 2000;
const SHIFT_TRANSITION = "transform var(--motion-duration-fast) var(--motion-ease-out)";
const SETTLE_TRANSITION = "transform var(--motion-duration-normal) var(--motion-ease-out)";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** The nearest ancestor that scrolls vertically, or null for the page itself. */
function scrollParent(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }
  return null;
}

/** `items` in the order of `order`; items missing from it keep their place at the end. */
function inOrder<T>(
  items: readonly T[],
  getId: (item: T) => string,
  order: readonly string[],
): T[] {
  const byId = new Map(items.map((item) => [getId(item), item]));
  const sorted = order.flatMap((id) => {
    const item = byId.get(id);
    byId.delete(id);
    return item === undefined ? [] : [item];
  });
  return [...sorted, ...byId.values()];
}

function setTransform(row: HTMLElement, offset: number, transition: string): void {
  row.style.transition = transition;
  row.style.transform = offset === 0 ? "" : `translateY(${offset}px)`;
}

/**
 * A list the owner reorders by hand (024 T2420, plan § UI « Drag »): a long-press (300 ms) on the
 * handle with a finger, a drag of the handle with a mouse, or Space / arrows / Space from the
 * keyboard; Escape cancels. The list scrolls by itself near the edges of its scroll container,
 * each step is read through a `role="status"` line, and rows slide aside without motion when
 * reduced motion is asked for. Controlled: `onMove` fires once per drop; the dropped order shows
 * until `items` comes back reordered. No dependency.
 */
export function SortableList<T>({
  items,
  getId,
  getLabel,
  renderItem,
  onMove,
  announcements,
  handleLabel,
  instructions,
  className,
  itemClassName,
  testId,
}: SortableListProps<T>) {
  const instructionsId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const handleRefs = useRef(new Map<string, HTMLElement>());
  const offsets = useRef(new Map<string, number>());
  const stateRef = useRef<SortDragState>(SORT_IDLE);
  const sessionRef = useRef<Session | null>(null);
  const settleRef = useRef<Settle | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  const shown = pending && pending.base === items ? inOrder(items, getId, pending.order) : items;
  const shownIds = shown.map(getId);

  // Latest props for the window listeners, which live across renders.
  const latest = useRef({ shown, shownIds, getId, getLabel, onMove, announcements, items });
  useLayoutEffect(() => {
    latest.current = { shown, shownIds, getId, getLabel, onMove, announcements, items };
  });

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(null), PENDING_MAX_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  const measure = useCallback((): SortSlot[] => {
    const list = listRef.current;
    if (!list) return [];
    const listTop = list.getBoundingClientRect().top;
    return latest.current.shownIds.map((id) => {
      const rect = rowRefs.current.get(id)?.getBoundingClientRect();
      return { top: (rect?.top ?? listTop) - listTop, height: rect?.height ?? 0 };
    });
  }, []);

  const paint = useCallback((state: Extract<SortDragState, { kind: "dragging" }>) => {
    const reduced = sessionRef.current?.reducedMotion ?? false;
    const ids = latest.current.shownIds;
    ids.forEach((id, index) => {
      const row = rowRefs.current.get(id);
      if (!row) return;
      const isDragged = index === state.fromIndex;
      const offset = isDragged
        ? draggedTop(state) - (state.slots[index]?.top ?? 0)
        : shiftFor(state.slots, index, state.fromIndex, state.toIndex);
      if (offsets.current.get(id) === offset) return;
      offsets.current.set(id, offset);
      const animated = !reduced && (!isDragged || state.via === "keyboard");
      setTransform(row, offset, animated ? SHIFT_TRANSITION : "none");
    });
    if (state.via === "keyboard") {
      rowRefs.current.get(state.id)?.scrollIntoView?.({ block: "nearest" });
    }
  }, []);

  const resetRows = useCallback((animated: boolean) => {
    for (const [id, row] of rowRefs.current) {
      if (offsets.current.get(id)) setTransform(row, 0, animated ? SETTLE_TRANSITION : "none");
      setWillChange(row, "");
    }
    offsets.current.clear();
  }, []);

  const say = useCallback(
    (kind: SortAnnouncementKind, id: string, position: number, total: number) => {
      const { shown: rows, getId: idOf, getLabel: labelOf, announcements: lines } = latest.current;
      const item = rows.find((row) => idOf(row) === id);
      setMessage(lines[kind](item === undefined ? "" : labelOf(item), position, total));
    },
    [],
  );

  // `dispatch` and the session helpers call each other; a ref breaks the cycle.
  const dispatchRef = useRef<(event: SortDragEvent) => void>(() => {});

  const startPointerSession = useCallback(() => {
    const list = listRef.current;
    const reducedMotion = prefersReducedMotion();
    const container = list ? scrollParent(list) : null;
    const scrollTop = () => (container ? container.scrollTop : window.scrollY);
    const startScroll = scrollTop();
    let lastScroll = startScroll;
    let frame = 0;

    const onMove = (event: PointerEvent) => {
      dispatchRef.current({ type: "pointerMove", pointerId: event.pointerId, y: event.clientY });
    };
    const onUp = (event: PointerEvent) =>
      dispatchRef.current({ type: "pointerUp", pointerId: event.pointerId });
    const onCancel = (event: PointerEvent) =>
      dispatchRef.current({ type: "pointerCancel", pointerId: event.pointerId });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || stateRef.current.kind !== "dragging") return;
      event.preventDefault();
      dispatchRef.current({ type: "cancel" });
    };
    const tick = () => {
      const state = stateRef.current;
      if (state.kind === "dragging") {
        const rect = container?.getBoundingClientRect();
        const speed = autoScrollSpeed(
          state.pointerY,
          rect?.top ?? 0,
          rect?.bottom ?? window.innerHeight,
        );
        if (speed !== 0) {
          if (container) container.scrollTop += speed;
          else window.scrollBy(0, speed);
        }
        const now = scrollTop();
        if (now !== lastScroll) {
          lastScroll = now;
          dispatchRef.current({ type: "scroll", scrollDelta: now - startScroll });
        }
      }
      frame = requestAnimationFrame(tick);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    frame = requestAnimationFrame(tick);
    sessionRef.current = {
      reducedMotion,
      stop: () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onKey);
      },
    };
  }, []);

  const endSession = useCallback(
    (
      ended: Extract<SortDragState, { kind: "dragging" }>,
      commit: { id: string; toIndex: number } | undefined,
    ) => {
      const reduced = sessionRef.current?.reducedMotion ?? prefersReducedMotion();
      sessionRef.current?.stop();
      sessionRef.current = null;
      setActiveId(null);
      const refocus = ended.via === "keyboard";
      if (ended.via === "pointer") {
        // A mouse drag ends with a click on whatever is under it: swallow that one.
        const swallow = (event: MouseEvent) => {
          event.stopPropagation();
          event.preventDefault();
        };
        window.addEventListener("click", swallow, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      }
      if (!commit) {
        resetRows(!reduced);
        return;
      }
      const row = rowRefs.current.get(commit.id);
      settleRef.current = {
        id: commit.id,
        visualTop: reduced ? null : (row?.getBoundingClientRect().top ?? null),
        refocus,
      };
      const { items: base, shownIds: ids, onMove: move } = latest.current;
      setPending({ base, order: moveItem(ids, ids.indexOf(commit.id), commit.toIndex) });
      move(commit.id, commit.toIndex);
    },
    [resetRows],
  );

  const dispatch = useCallback(
    (event: SortDragEvent) => {
      const previous = stateRef.current;
      const [next, effects] = sortDragReducer(previous, event);
      stateRef.current = next;
      if (effects.announce) {
        const { kind, id, position, total } = effects.announce;
        say(kind, id, position, total);
      }
      if (next.kind === "pressing" && previous.kind !== "pressing") startPointerSession();
      if (next.kind === "idle" && previous.kind === "pressing") {
        sessionRef.current?.stop();
        sessionRef.current = null;
      }
      if (effects.started && next.kind === "dragging") {
        if (!sessionRef.current)
          sessionRef.current = { reducedMotion: prefersReducedMotion(), stop: () => {} };
        const lifted = rowRefs.current.get(next.id);
        if (lifted) setWillChange(lifted, "transform");
        setActiveId(next.id);
      }
      if (next.kind === "dragging") paint(next);
      if (effects.ended && previous.kind === "dragging") endSession(previous, effects.commit);
    },
    [endSession, paint, say, startPointerSession],
  );
  useLayoutEffect(() => {
    dispatchRef.current = dispatch;
  }, [dispatch]);

  // A sync that changes the rows under a drag would mislead its measures: the drag lets go.
  const dragItems = useRef(items);
  useEffect(() => {
    if (dragItems.current === items) return;
    dragItems.current = items;
    if (stateRef.current.kind !== "idle") dispatch({ type: "cancel" });
  }, [items, dispatch]);

  // After a committed drop renders the new order: rows lose their offsets in the same frame, and
  // the dropped row glides from where the finger left it into its slot.
  useLayoutEffect(() => {
    const settle = settleRef.current;
    if (!settle) return;
    settleRef.current = null;
    resetRows(false);
    const row = rowRefs.current.get(settle.id);
    if (row && settle.visualTop !== null) {
      const delta = settle.visualTop - row.getBoundingClientRect().top;
      if (delta !== 0) {
        setTransform(row, delta, "none");
        void row.offsetHeight; // commit the start position before animating to the slot
        setTransform(row, 0, SETTLE_TRANSITION);
      }
    }
    if (settle.refocus) handleRefs.current.get(settle.id)?.focus({ preventScroll: true });
  });

  // A finger dragging a row must not scroll the page: touchmove is cancelled while it moves.
  // Non-passive on the list only, so the rest of the page keeps its fast scrolling.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const onTouchMove = (event: TouchEvent) => {
      const state = stateRef.current;
      if (state.kind === "dragging" && state.via === "pointer") event.preventDefault();
    };
    list.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => list.removeEventListener("touchmove", onTouchMove);
  }, []);

  // Long-press timer for a finger on a handle.
  const pressTimer = useRef<number | null>(null);
  const clearPressTimer = () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  useEffect(
    () => () => {
      clearPressTimer();
      sessionRef.current?.stop();
      sessionRef.current = null;
    },
    [],
  );

  const handlePropsFor = (
    id: string,
    index: number,
    label: string,
  ): HTMLAttributes<HTMLElement> => {
    const active = activeId === id;
    const style: CSSProperties = {
      touchAction: "manipulation",
      WebkitTouchCallout: "none",
      WebkitUserSelect: "none",
      userSelect: "none",
      cursor: active ? "grabbing" : "grab",
    };
    return {
      role: "button",
      tabIndex: 0,
      "aria-label": handleLabel(label),
      "aria-describedby": instructions ? instructionsId : undefined,
      style,
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        if (!event.isPrimary || event.button !== 0) return;
        // The row's own swipe and long-press must not start under the handle.
        event.stopPropagation();
        handleRefs.current.set(id, event.currentTarget);
        const touch = event.pointerType === "touch";
        if (!touch) event.preventDefault(); // no text selection while a mouse drags
        dispatch({
          type: "press",
          id,
          index,
          pointerId: event.pointerId,
          touch,
          y: event.clientY,
          slots: measure(),
        });
        if (touch && stateRef.current.kind === "pressing") {
          clearPressTimer();
          pressTimer.current = window.setTimeout(() => {
            pressTimer.current = null;
            dispatch({ type: "longPress" });
          }, SORT_LONG_PRESS_MS);
        }
      },
      onPointerUp: clearPressTimer,
      onPointerCancel: clearPressTimer,
      onContextMenu: (event) => {
        // Android opens a context menu on a long-press: the hold belongs to the drag.
        if (stateRef.current.kind !== "idle") event.preventDefault();
      },
      onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
        const state = stateRef.current;
        const keyboardDrag = state.kind === "dragging" && state.via === "keyboard";
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          if (keyboardDrag) {
            dispatch({ type: "keyDrop" });
          } else if (state.kind === "idle") {
            handleRefs.current.set(id, event.currentTarget);
            dispatch({ type: "keyPickUp", id, index, slots: measure() });
          }
        } else if (keyboardDrag && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
          event.preventDefault();
          dispatch({ type: "keyMove", step: event.key === "ArrowUp" ? -1 : 1 });
        } else if (keyboardDrag && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          dispatch({ type: "cancel" });
        }
      },
      onBlur: () => {
        const state = stateRef.current;
        if (state.kind === "dragging" && state.via === "keyboard") dispatch({ type: "cancel" });
      },
    };
  };

  return (
    <>
      <ol ref={listRef} className={className} data-testid={testId}>
        {shown.map((item, index) => {
          const id = getId(item);
          const dragging = activeId === id;
          return (
            <li
              key={id}
              ref={(node) => {
                if (node) rowRefs.current.set(id, node);
                else rowRefs.current.delete(id);
              }}
              data-sortable-id={id}
              data-dragging={dragging || undefined}
              className={[
                itemClassName,
                dragging ? "relative z-10 rounded-card bg-carte shadow-carte" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {renderItem(item, {
                handleProps: handlePropsFor(id, index, getLabel(item)),
                dragging,
              })}
            </li>
          );
        })}
      </ol>
      <p role="status" className="sr-only">
        {message}
      </p>
      {instructions ? (
        <span id={instructionsId} hidden>
          {instructions}
        </span>
      ) : null}
    </>
  );
}

function setWillChange(row: HTMLElement, value: string): void {
  row.style.willChange = value;
}
