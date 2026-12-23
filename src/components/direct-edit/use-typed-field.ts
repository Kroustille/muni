"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import type { TextRules } from "@/application/direct-edit/text-rules";
import {
  createTextSession,
  type LeaveOutcome,
  type TextSession,
} from "@/application/direct-edit/text-session";
import type { AppliedEdit, UndoPlan } from "@/application/direct-edit/types";
import type { UnfinishedTexts } from "@/application/direct-edit/unfinished-texts";
import { useHideBottomNav } from "@/components/nav-visibility";
import { t } from "@/i18n";

import { useDirectEditBackend } from "./direct-edit-backend";
import { useDirectEdit, useFieldTools } from "./direct-edit-scope";
import { coveredBy, endsTyping } from "./direct-text-logic";
import type { LeftBy } from "./leaving";
import { useLeaving } from "./use-leaving";

export type FieldNotice = { kind: "refused" | "failed" | "gone" | "given_back"; text: string };

/** The page says what is wrong; nothing was written. */
class RefusedError extends Error {}

/** Each field reads its own words: the session neither limits nor requires them. */
const ANY_TEXT: TextRules = { required: false, max: Number.POSITIVE_INFINITY, lines: "many" };

/** A number or one line of a list has nothing to offer after a crash. */
const NO_COPIES: UnfinishedTexts = {
  keep() {},
  flush() {},
  forget() {},
  leftovers: () => Promise.resolve([]),
  drop() {},
  close() {},
};

const KEYBOARD_MARGIN_PX = 24;

type Refused = "keep" | "give_back";

export type TypedFieldOptions = {
  field: string;
  /** The stored value, as the field shows it. */
  stored: string;
  /** Keeps the words on the device while they are typed (FR-024). */
  copies: boolean;
  /** Why these words can't be saved, or null. */
  refuse(text: string): string | null;
  /** Refused words: `keep` leaves the field open, `give_back` closes it on the stored value. */
  refused: Refused | ((text: string) => Refused);
  save(text: string): Promise<AppliedEdit | null>;
  onSaved?(saved: { was: string; is: string; undo: UndoPlan; note: string | undefined }): void;
  /** Where the focus goes after a key ended the typing; the field's own button without it. */
  returnFocus?(): HTMLElement | null;
  /** Said when it was deleted elsewhere. */
  gone?: string;
  /** Where the cursor's line is, in a text taller than the screen; the whole input without it. */
  caretLine?(input: Element): DOMRect | null;
};

export type TypedField = {
  open: boolean;
  text: string;
  /** Something was typed since it opened. */
  touched: boolean;
  notice: FieldNotice | null;
  /** Set it on what can be touched without leaving the field. */
  root: React.RefObject<HTMLDivElement | null>;
  openHere(): void;
  /** With the cursor there, in the words. */
  openAt(caret: number): void;
  type(next: string): void;
  leave(by: LeftBy): void;
  revert(): void;
  restore(): Promise<void>;
  /** Return on one line, Échap everywhere. */
  onKeyDown(event: KeyboardEvent, lines?: "one" | "many"): void;
};

/**
 * What `DirectNumber`, `DirectPair`, `DirectLink` and `DirectLines` share: a text session, the
 * ways out, and the message under the field.
 */
export function useTypedField(options: TypedFieldOptions): TypedField {
  const { field, stored } = options;
  const { owner, openField, open: openThis, shut } = useDirectEdit();
  const { resumed } = useFieldTools();
  const backend = useDirectEditBackend();
  const open = openField === field;

  const root = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState<FieldNotice | null>(null);
  const latest = useRef(options);
  latest.current = options;

  // As in DirectText: it starts with the render that opens the field, and outlives the field when
  // its words couldn't be saved.
  const typing = useRef<{ session: TextSession; was: string } | null>(null);
  if (open && typing.current === null) {
    typing.current = {
      was: stored,
      session: createTextSession({
        ref: { owner, field },
        stored,
        rules: ANY_TEXT,
        resumed: options.copies ? resumed : undefined,
        unfinished: options.copies ? backend.unfinished() : NO_COPIES,
        async save(value) {
          const text = value ?? "";
          const why = latest.current.refuse(text);
          if (why !== null) throw new RefusedError(why);
          return latest.current.save(text);
        },
      }),
    };
  }

  const givesBack = (text: string): boolean => {
    const { refused } = latest.current;
    return (typeof refused === "function" ? refused(text) : refused) === "give_back";
  };

  const refusal = useRef("");
  const leaveSession = async (): Promise<LeaveOutcome> => {
    const session = typing.current?.session;
    if (session === undefined) return { kind: "unchanged" };
    const outcome = await session.leave();
    if (outcome.kind !== "kept" || !(outcome.error instanceof RefusedError)) return outcome;
    refusal.current = outcome.error.message;
    if (!givesBack(session.text)) return outcome;
    // The words from before the typing, even when some were saved in the background meanwhile.
    session.revert();
    const back = await session.leave();
    return back.kind === "kept" ? back : { kind: "restored" };
  };

  const onLeft = (outcome: LeaveOutcome, by: LeftBy) => {
    if (outcome.kind === "kept") {
      if (outcome.error instanceof RefusedError)
        setNotice({ kind: "refused", text: refusal.current });
      else if (outcome.reason === "gone")
        setNotice({ kind: "gone", text: latest.current.gone ?? t("edit.gone") });
      else setNotice({ kind: "failed", text: t("edit.failed") });
      return;
    }
    const was = typing.current?.was ?? "";
    typing.current = null;
    setDraft(null);
    setNotice(outcome.kind === "restored" ? { kind: "given_back", text: refusal.current } : null);
    const { returnFocus, onSaved } = latest.current;
    shut(field, { focus: by === "key" && returnFocus === undefined });
    if (by === "key") returnFocus?.()?.focus({ preventScroll: true });
    if (outcome.kind !== "saved") return;
    const note = outcome.elsewhere ? t("edit.elsewhere") : undefined;
    onSaved?.({ was, is: outcome.value ?? "", undo: outcome.undo, note });
  };

  const { leave } = useLeaving({
    active: open,
    fieldRef: { owner, field },
    root,
    leave: leaveSession,
    checkpoint: () => typing.current?.session.checkpoint() ?? Promise.resolve(),
    stuck: () => {
      const session = typing.current?.session;
      if (session?.touched !== true || givesBack(session.text)) return false;
      return latest.current.refuse(session.text) !== null;
    },
    onLeft,
  });
  useHideBottomNav(open, { keepRoom: true });

  // A sync before the first key is shown; after it, the words typed stay.
  useEffect(() => {
    const session = typing.current?.session;
    if (session === undefined) return;
    session.follow(stored);
    if (!session.touched) setDraft(session.text);
  }, [stored]);

  // The keyboard is up: one scroll at most, and only when it covers the field.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!open || !viewport) return;
    const onResize = () => {
      const input = document.activeElement;
      if (input === null || root.current?.contains(input) !== true) return;
      const band = { top: viewport.offsetTop, height: viewport.height };
      const line = latest.current.caretLine?.(input) ?? input.getBoundingClientRect();
      const by = coveredBy(line, band, KEYBOARD_MARGIN_PX);
      if (by === 0) return;
      viewport.removeEventListener("resize", onResize);
      window.scrollBy({ top: by });
    };
    viewport.addEventListener("resize", onResize);
    return () => viewport.removeEventListener("resize", onResize);
  }, [open]);

  const openHere = () => {
    setNotice(null);
    openThis(field);
  };
  const openAt = (caret: number) => {
    setNotice(null);
    openThis(field, { caret });
  };

  return {
    open,
    text: draft ?? typing.current?.session.text ?? stored,
    touched: typing.current?.session.touched ?? false,
    notice,
    root,
    openHere,
    openAt,
    type(next) {
      typing.current?.session.type(next);
      setDraft(next);
      setNotice(null);
    },
    leave,
    revert() {
      const session = typing.current?.session;
      session?.revert();
      setNotice(null);
      setDraft(session?.text ?? null);
      if (open) openThis(field);
      else typing.current = null;
    },
    async restore() {
      const edits = await backend.edits();
      await edits.undo([{ kind: "restore", owner }]);
      setNotice(null);
      if (open) leave("elsewhere");
      else openHere();
    },
    onKeyDown(event, lines = "one") {
      const { key, keyCode } = event;
      const { isComposing } = event.nativeEvent;
      if (!endsTyping({ key, keyCode, isComposing }, lines)) return;
      event.preventDefault();
      // Échap ends the typing only: not the panel or the sheet around it.
      event.stopPropagation();
      leave("key");
    },
  };
}
