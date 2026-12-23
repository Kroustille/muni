"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import {
  createTextSession,
  type LeaveOutcome,
  type TextSession,
} from "@/application/direct-edit/text-session";
import type { TextRules } from "@/application/direct-edit/text-rules";
import type { FieldEdit } from "@/application/direct-edit/types";
import { useHideBottomNav } from "@/components/nav-visibility";
import { Button } from "@/components/ui/Button";
import { t } from "@/i18n";

import { useDirectEditBackend } from "./direct-edit-backend";
import { useDirectEdit, useFieldTools } from "./direct-edit-scope";
import {
  coveredBy,
  endsTyping,
  fieldLabel,
  insertsLineBreak,
  mirrored,
  movedAway,
  onOneLine,
  opensOnClick,
} from "./direct-text-logic";
import { FieldButton } from "./field-button";
import type { LeftBy } from "./leaving";
import { lineAt, offsetAtPoint, wordsSelected } from "./read-words";
import { useLeaving } from "./use-leaving";

export type DirectTextProps = {
  field: string;
  /** « le titre » */
  name: string;
  value: string | null;
  rules: TextRules;
  className: string;
  as?: "h1" | "h2" | "p" | "span";
  inputMode?: "text" | "url" | "numeric";
  placeholder?: string;
  edit(value: string | null): FieldEdit;
  messages: {
    changed: string;
    added?: string;
    removed?: string;
    blank?: string;
    tooLong: string;
    /** Deleted elsewhere, for an entry of a page rather than the page itself. */
    gone?: string;
  };
  readTestId?: string;
  /** Guillemets, left rule: drawn around the words, read or edited. */
  frame?(text: ReactNode): ReactNode;
  /** On a long text: beside « OK » while it is open (« Retirer ce jour »). Using it isn't leaving. */
  beside?: ReactNode;
};

type Notice = "too_long" | "failed" | "gone" | "restored";
type Typing = { session: TextSession; initial: string; wasEmpty: boolean };

/** Room kept between the cursor's line and the keyboard. */
const CARET_MARGIN_PX = 24;

/** What scrolls around a field in a sheet; null on a page. */
function sheetBody(field: HTMLElement | null): HTMLElement | null {
  if (field === null || field.closest("dialog") === null) return null;
  let box = field.parentElement;
  while (box !== null && !["auto", "scroll"].includes(getComputedStyle(box).overflowY))
    box = box.parentElement;
  return box;
}

/**
 * A text read as plain text, and edited in the same place once touched (028 FR-006 to FR-010).
 * Nothing shows while it is empty and closed: its « + » button opens it.
 */
export function DirectText({
  field,
  name,
  value,
  rules,
  className,
  as: Tag = "p",
  inputMode = "text",
  placeholder,
  edit,
  messages,
  readTestId = "edit-read",
  frame = (text) => text,
  beside,
}: DirectTextProps): ReactNode {
  const { owner, openField, open: openThis, shut } = useDirectEdit();
  const { resumed, applyEdit, tell } = useFieldTools();
  const backend = useDirectEditBackend();
  const open = openField === field;

  const rootRef = useRef<HTMLDivElement>(null);
  const readRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messageId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pressed, setPressed] = useState(false);
  /** Saved, but not read back from the device yet: the old text must not flash. */
  const [ahead, setAhead] = useState<{ from: string | null; to: string | null } | null>(null);
  const press = useRef<{ x: number; y: number; selected: boolean } | null>(null);

  const latest = useRef({ value, edit });
  latest.current = { value, edit };

  // The session starts with the first render of the open field, so its words are there when the
  // focus comes, in the same task. It outlives the field when the words couldn't be saved.
  const typing = useRef<Typing | null>(null);
  if (open && typing.current === null) {
    const stored = value ?? "";
    const session = createTextSession({
      ref: { owner, field },
      stored,
      rules,
      resumed,
      unfinished: backend.unfinished(),
      save: (next) => applyEdit(latest.current.edit(next)),
    });
    typing.current = { session, initial: session.text, wasEmpty: stored.trim() === "" };
  }
  const session = typing.current?.session ?? null;

  const saidOf = (saved: string | null): string => {
    if (saved === null) return messages.removed ?? messages.changed;
    return typing.current?.wasEmpty === true
      ? (messages.added ?? messages.changed)
      : messages.changed;
  };

  const onLeft = (outcome: LeaveOutcome, by: LeftBy) => {
    if (outcome.kind === "kept") {
      setNotice(outcome.reason);
      return;
    }
    const said = outcome.kind === "saved" ? saidOf(outcome.value) : "";
    typing.current = null;
    setDraft(null);
    setNotice(outcome.kind === "restored" ? "restored" : null);
    if (outcome.kind === "saved") setAhead({ from: latest.current.value, to: outcome.value });
    shut(field, { focus: by === "key" });
    if (outcome.kind !== "saved") return;
    tell(outcome.undo, said, outcome.elsewhere ? t("edit.elsewhere") : undefined);
  };

  const { leave } = useLeaving({
    active: open,
    fieldRef: { owner, field },
    root: rootRef,
    leave: () => typing.current?.session.leave() ?? Promise.resolve({ kind: "unchanged" }),
    checkpoint: () => typing.current?.session.checkpoint() ?? Promise.resolve(),
    // Untouched, a text from before the limit may be left as it is.
    stuck: () =>
      typing.current?.session.touched === true &&
      typing.current.session.text.trim().length > rules.max,
    ifGone: () => {
      const { session } = typing.current ?? {};
      const undo = session?.undoIfGone() ?? null;
      if (session === undefined || undo === null) return null;
      return { message: saidOf(session.text.trim() === "" ? null : session.text), undo };
    },
    onLeft,
  });
  useHideBottomNav(open, { keepRoom: true });

  useEffect(() => {
    setAhead(null);
  }, [value]);

  /** The words change under the field: a sync before the first key, « Rétablir ». */
  const showSession = (next: TextSession) => {
    if (inputRef.current !== null && inputRef.current.value !== next.text)
      inputRef.current.value = next.text;
    setDraft(next.text);
  };

  useEffect(() => {
    const current = typing.current?.session;
    if (current === undefined) return;
    current.follow(value ?? "");
    if (!current.touched) showSession(current);
  }, [value]);

  // Android's Return has no key; React's own `onBeforeInput` doesn't say which input it is.
  const { lines } = rules;
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useEffect(() => {
    const input = inputRef.current;
    if (!open || input === null || lines === "many") return;
    const onBeforeInput = (event: InputEvent) => {
      if (!insertsLineBreak(event)) return;
      event.preventDefault();
      leaveRef.current("key");
    };
    input.addEventListener("beforeinput", onBeforeInput);
    return () => input.removeEventListener("beforeinput", onBeforeInput);
  }, [open, lines]);

  // The keyboard is up: one scroll at most, and only when it covers the cursor's line.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    // A sheet scrolls by itself, below.
    if (!open || !viewport || sheetBody(inputRef.current) !== null) return;
    const onResize = () => {
      const input = inputRef.current;
      const read = readRef.current;
      if (input === null || read === null || document.activeElement !== input) return;
      const line = lineAt(read, input.selectionEnd);
      if (line === null) return;
      const band = { top: viewport.offsetTop, height: viewport.height };
      const by = coveredBy(line, band, CARET_MARGIN_PX);
      if (by === 0) return;
      viewport.removeEventListener("resize", onResize);
      window.scrollBy({ top: by });
    };
    viewport.addEventListener("resize", onResize);
    return () => viewport.removeEventListener("resize", onResize);
  }, [open]);

  // In a sheet, the box that scrolls shrinks with the keyboard, and the words grow past its foot:
  // the cursor's line stays in it.
  const showLine = useRef(() => {});
  showLine.current = () => {
    const input = inputRef.current;
    const read = readRef.current;
    const body = sheetBody(input);
    if (body === null || input === null || read === null || document.activeElement !== input)
      return;
    const line = lineAt(read, input.selectionEnd);
    if (line !== null)
      body.scrollTop += coveredBy(line, body.getBoundingClientRect(), CARET_MARGIN_PX);
  };
  useLayoutEffect(() => {
    const body = open ? sheetBody(inputRef.current) : null;
    if (body === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => showLine.current());
    observer.observe(body);
    return () => observer.disconnect();
  }, [open]);
  useLayoutEffect(() => showLine.current(), [draft]);

  const stored = ahead !== null && ahead.from === value ? ahead.to : value;
  const text = session === null ? (stored ?? "") : (draft ?? session.text);
  if (!open && text.trim() === "" && notice === null) return null;

  const openHere = (caret?: number) => {
    setNotice(null);
    openThis(field, { caret });
  };

  const onPointerDown = (event: PointerEvent) => {
    if (open) return;
    press.current = { x: event.clientX, y: event.clientY, selected: wordsSelected() };
    setPressed(true);
  };
  const release = () => setPressed(false);

  const onClick = (event: MouseEvent) => {
    if (open || readRef.current === null) return;
    const start = press.current;
    press.current = null;
    const point = { x: event.clientX, y: event.clientY };
    const opens = opensOnClick({
      selected: wordsSelected(),
      selectedAtStart: start?.selected ?? false,
      moved: start !== null && movedAway(start, point),
      onLink: event.target instanceof Element && event.target.closest("a") !== null,
    });
    if (opens) openHere(offsetAtPoint(readRef.current, point));
  };

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const input = event.currentTarget;
    if (lines === "one" && /[\r\n]/u.test(input.value)) {
      const at = onOneLine(input.value.slice(0, input.selectionEnd)).length;
      input.value = onOneLine(input.value);
      input.setSelectionRange(at, at);
    }
    typing.current?.session.type(input.value);
    setDraft(input.value);
    setNotice(null);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const { key, keyCode } = event;
    if (!endsTyping({ key, keyCode, isComposing: event.nativeEvent.isComposing }, lines)) return;
    event.preventDefault();
    // Échap ends the typing only: not the panel or the sheet around it.
    event.stopPropagation();
    leave("key");
  };

  const revert = () => {
    if (session === null) return;
    session.revert();
    setNotice(null);
    if (open) {
      showSession(session);
      inputRef.current?.focus({ preventScroll: true });
    } else {
      typing.current = null;
      setDraft(null);
    }
  };

  const restore = async () => {
    const edits = await backend.edits();
    await edits.undo([{ kind: "restore", owner }]);
    setNotice(null);
    if (open) leave("elsewhere");
    else openHere();
  };

  return (
    <div
      ref={rootRef}
      className="direct-edit"
      data-field={field}
      data-pattern={lines === "one" ? "line" : "text"}
      data-open={open ? "" : undefined}
    >
      <div
        className="direct-edit-ground"
        data-pressed={pressed && !open ? "" : undefined}
        onPointerDown={onPointerDown}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        // The ground is taller than a line: a tap beside the words keeps the cursor in them.
        onMouseDown={(event) => {
          if (open && event.target !== inputRef.current) event.preventDefault();
        }}
        onClick={onClick}
      >
        {frame(
          <div className="direct-edit-box">
            <Tag
              ref={(node: HTMLElement | null) => {
                readRef.current = node;
              }}
              className={`${className} direct-edit-text`}
              data-testid={readTestId}
            >
              {open ? mirrored(text) : text}
            </Tag>
            {open ? (
              <textarea
                ref={inputRef}
                className={`${className} direct-edit-text placeholder:text-sourdine`}
                data-like={Tag}
                data-testid="edit-input"
                rows={1}
                defaultValue={typing.current?.initial}
                placeholder={placeholder}
                enterKeyHint={lines === "one" ? "done" : undefined}
                inputMode={inputMode}
                autoCapitalize={inputMode === "url" ? "none" : undefined}
                spellCheck={inputMode === "url" ? false : undefined}
                aria-label={fieldLabel(name)}
                aria-invalid={notice !== null && notice !== "restored" ? true : undefined}
                aria-describedby={notice !== null ? messageId : undefined}
                onChange={onChange}
                onKeyDown={onKeyDown}
              />
            ) : null}
          </div>,
        )}
      </div>

      {open ? null : <FieldButton name={name} onOpen={() => openHere()} />}

      {notice !== null ? (
        <div className="flex flex-wrap items-center gap-x-2 pt-1 text-sm">
          <p
            id={messageId}
            role={notice === "restored" ? "status" : "alert"}
            data-testid={notice === "gone" ? "edit-gone" : "edit-message"}
            className={notice === "restored" ? "text-sourdine" : "font-medium text-erreur"}
          >
            {noticeText(notice, messages)}
          </p>
          {notice === "gone" ? (
            <Button
              variant="quiet"
              size="sm"
              data-testid="edit-gone-restore"
              onClick={() => void restore()}
            >
              {t("edit.gone.restore")}
            </Button>
          ) : null}
          {notice === "too_long" || notice === "failed" ? (
            <Button variant="quiet" size="sm" data-testid="edit-revert" onClick={revert}>
              {t("edit.revert")}
            </Button>
          ) : null}
        </div>
      ) : null}

      {open && lines === "many" ? (
        <div
          className="flex flex-wrap items-center justify-end gap-x-2"
          // Beside « OK » is nearly « OK »: the keyboard must not go while the field stays open.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => leave("key")}
        >
          {beside === undefined ? null : (
            <div
              className="mr-auto"
              onClick={(event) => event.stopPropagation()}
              onKeyDown={onKeyDown}
            >
              {beside}
            </div>
          )}
          <Button
            variant="quiet"
            size="sm"
            data-testid="edit-ok"
            // Tab leaves the text at once; the keyboard ends it with Échap.
            tabIndex={-1}
          >
            {t("edit.ok")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function noticeText(notice: Notice, messages: DirectTextProps["messages"]): string {
  if (notice === "too_long") return messages.tooLong;
  if (notice === "restored") return messages.blank ?? t("edit.titleBack");
  if (notice === "gone") return messages.gone ?? t("edit.gone");
  return t("edit.failed");
}
