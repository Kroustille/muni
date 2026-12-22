"use client";

import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";

import type { LeaveOutcome } from "@/application/direct-edit/text-session";
import type { FieldRef } from "@/application/direct-edit/types";

import {
  createLanding,
  LANDING_MS,
  leavesOnFocusOut,
  leavesOnPointerUp,
  movedAway,
  type Landing,
} from "./direct-text-logic";
import { getOpenField, setOpenField, type OpenField } from "./open-field";

/** `key`: Return, Échap or « OK », so the focus goes back to the field's button. */
export type LeftBy = "key" | "elsewhere";

const KEEPS_TYPING = "[data-keeps-typing]";
const inKeepsTyping = (target: EventTarget | null) =>
  target instanceof Element && target.closest(KEEPS_TYPING) !== null;

const after = (ms: number, run: () => void) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

/**
 * Every way out of an open field (028, plan § Leaving). All of them save, at once; the field folds
 * only when the tap in progress has landed, so that nothing moves under the finger.
 */
export function useLeaving(options: {
  /** The field is open. */
  active: boolean;
  fieldRef: FieldRef;
  /** Moving the focus inside it isn't leaving. */
  root: RefObject<HTMLElement | null>;
  /** Saves. Called again only after it kept the field open. */
  leave(): Promise<LeaveOutcome>;
  checkpoint(): Promise<void>;
  stuck(): boolean;
  /** The save has ended and the tap has landed. The component may be gone. */
  onLeft(outcome: LeaveOutcome, by: LeftBy): void;
}): { leave(by: LeftBy): void } {
  const latest = useRef(options);
  latest.current = options;

  const run = useMemo(() => {
    let promise: Promise<LeaveOutcome> | null = null;
    /** Left for good, until it opens again: folding it gives one more `focusout`. */
    let over = false;
    return {
      opened() {
        if (over) promise = null;
        over = false;
      },
      get over() {
        return over;
      },
      leave(by: LeftBy, landed: Promise<void> | null = null): Promise<LeaveOutcome> {
        if (promise !== null) return promise;
        const saved = latest.current.leave();
        promise = saved;
        void Promise.all([saved, landed]).then(([outcome]) => {
          over = outcome.kind !== "kept";
          if (!over) promise = null;
          latest.current.onLeft(outcome, by);
        });
        return saved;
      },
    };
  }, []);

  const { active, root } = options;
  const { owner, field } = options.fieldRef;
  const { kind, id } = owner;

  useLayoutEffect(() => {
    const box = root.current;
    if (!active || box === null) return;
    run.opened();

    const open: OpenField = {
      ref: { owner: { kind, id }, field },
      leave: () => run.leave("elsewhere"),
      checkpoint: () => latest.current.checkpoint(),
      stuck: () => latest.current.stuck(),
    };
    setOpenField(open);

    /** The finger, or the mouse button, from its press to its click. */
    let press: { target: EventTarget | null; x: number; y: number; up: boolean } | null = null;
    let landing: Landing | null = null;

    /** Resolves when the tap in progress has landed; null without one. */
    const tapLanded = (): Promise<void> | null => {
      if (press === null) return null;
      const pressed = !press.up;
      return new Promise((resolve) => {
        landing = createLanding({ pressed, after, landed: resolve });
      });
    };
    const checkpoint = () => {
      if (!run.over) void latest.current.checkpoint();
    };

    const onDown = (event: PointerEvent) => {
      press = { target: event.target, x: event.clientX, y: event.clientY, up: false };
    };
    const onUp = (event: PointerEvent) => {
      if (press === null) return;
      press.up = true;
      const released = press;
      // No click may follow; an old press must not explain a later `focusout`.
      setTimeout(() => {
        if (press === released) press = null;
      }, LANDING_MS);
      landing?.released();
      const inside = event.target instanceof Node && box.contains(event.target);
      const moved = movedAway(press, { x: event.clientX, y: event.clientY });
      if (leavesOnPointerUp({ inside, keepsTyping: inKeepsTyping(event.target), moved }))
        void run.leave("elsewhere", tapLanded());
    };
    const onCancel = () => {
      press = null;
      landing?.cancelled();
    };
    const onClick = () => {
      press = null;
      // After the click's own handlers, whichever element they are on.
      setTimeout(() => landing?.clicked(), 0);
    };
    const onFocusOut = (event: FocusEvent) => {
      const to = event.relatedTarget;
      const verdict = leavesOnFocusOut({
        toInside: to instanceof Node && box.contains(to),
        toKeepsTyping: inKeepsTyping(to),
        pointerInside: press?.target instanceof Node && box.contains(press.target),
        pointerKeepsTyping: inKeepsTyping(press?.target ?? null),
        windowLeft: document.activeElement === event.target || document.hidden,
      });
      if (verdict === "leave") void run.leave("elsewhere", tapLanded());
      if (verdict === "checkpoint") checkpoint();
    };
    const onVisibility = () => {
      if (document.hidden) checkpoint();
    };

    const capture = { capture: true } as const;
    window.addEventListener("pointerdown", onDown, capture);
    window.addEventListener("pointerup", onUp, capture);
    window.addEventListener("pointercancel", onCancel, capture);
    window.addEventListener("click", onClick, capture);
    window.addEventListener("pagehide", checkpoint);
    document.addEventListener("visibilitychange", onVisibility);
    box.addEventListener("focusout", onFocusOut);

    return () => {
      window.removeEventListener("pointerdown", onDown, capture);
      window.removeEventListener("pointerup", onUp, capture);
      window.removeEventListener("pointercancel", onCancel, capture);
      window.removeEventListener("click", onClick, capture);
      window.removeEventListener("pagehide", checkpoint);
      document.removeEventListener("visibilitychange", onVisibility);
      box.removeEventListener("focusout", onFocusOut);
      if (getOpenField() === open) setOpenField(null);
      // Unmounted, or another field opened: whatever took its place, the words are saved.
      if (!run.over) void run.leave("elsewhere");
    };
  }, [active, root, run, kind, id, field]);

  return { leave: (by) => void run.leave(by) };
}
