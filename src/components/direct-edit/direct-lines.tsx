"use client";

import { Plus } from "lucide-react";
import { useEffect, useId, useRef, type ClipboardEvent, type ReactNode } from "react";

import type { LineChange } from "@/application/direct-edit/line-change";
import type { FieldEdit } from "@/application/direct-edit/types";
import { buttonClasses } from "@/components/ui/button-styles";
import { fieldClasses } from "@/components/ui/field-styles";
import { t } from "@/i18n";

import { useDirectEdit, useFieldTools } from "./direct-edit-scope";
import { fieldLabel, insertsLineBreak } from "./direct-text-logic";
import { FieldButton } from "./field-button";
import { getOpenField } from "./open-field";
import { offsetAtPoint } from "./read-words";
import {
  allBlank,
  joinLines,
  joinParts,
  lineField,
  openLine,
  pastedLines,
  splitLines,
  splitParts,
} from "./typed-field-logic";
import { caretAtEnd, FieldMessage, inputProps, ReadGround, type Point } from "./typed-field-parts";
import { useTypedField } from "./use-typed-field";

type Column<T> = {
  name: string;
  text(line: T): string;
  /** `many`: long words wrap while they are typed, and may hold line breaks. */
  lines: "one" | "many";
  /** On `many`: Return goes to the next line of the list, Maj + Return breaks this one. */
  returns?: "next";
  /** How it reads; the first of several columns is quieter by default. */
  readClass?: string;
};

export type DirectLinesProps<T> = {
  field: string;
  /** « les ingrédients » */
  name: string;
  lines: readonly T[];
  ordered: boolean;
  columns: readonly Column<T>[];
  /** The line these texts make; null when it is empty. */
  build(texts: readonly string[]): T | null;
  edit(change: LineChange<T>): FieldEdit;
  addLabel: string;
  messages: {
    changed: string;
    added: string;
    removed: string;
    /** Several lines pasted at once; how many are new. */
    several?(count: number): string;
  };
  /** Why the list can't take this change (too long), or null. */
  refuse?(change: LineChange<T>): string | null;
  /** A line pasted among others, as the texts of its columns; whole in the last one without it. */
  readPasted?(line: string): readonly string[];
  /** « l'étape 2 », for the button of a line too long to be said whole. */
  lineName?(at: number): string;
  /** A thin rule between two lines. */
  divided?: boolean;
  /** Beside a line while it is read: what moves it. */
  beside?(line: T, at: number): ReactNode;
  /** Under a line, read or edited: what goes with it, or takes it away. */
  under?(line: T, at: number, tools: LineTools<T>): ReactNode;
};

export type LineTools<T> = {
  open: boolean;
  /**
   * Saves what is typed, then runs `task` on the line it makes. Not when the line went, nor when
   * its words were refused, unless `drop` gives those up.
   */
  leaveFirst(task: (line: T) => void, options?: { drop?: boolean }): Promise<void>;
};

/**
 * Ingredients, steps, a setlist (028 FR-006): a tap opens that line only. Return saves it and opens
 * a new one below, except in a text of several lines (`returns` says otherwise). An emptied line
 * goes. Several lines pasted at once make as many lines, undone together.
 */
export function DirectLines<T>(props: DirectLinesProps<T>): ReactNode {
  const { field, name, lines, ordered, addLabel } = props;
  const { openField, open } = useDirectEdit();
  const addRef = useRef<HTMLButtonElement>(null);
  /** Its page may show no list while it is empty: the « + » line has the button. */
  const addButton = () =>
    addRef.current ?? document.querySelector<HTMLElement>(`[data-add="${CSS.escape(field)}"]`);
  const opened = openLine(field, openField);
  const line = (at: number, was: T | null) => (
    <DirectLine
      key={lineField(field, at, was === null)}
      {...props}
      at={at}
      was={was}
      addButton={addButton}
    />
  );

  const rows = lines.map((value, at) => line(at, value));
  if (opened?.added) {
    const at = Math.min(opened.at, lines.length);
    rows.splice(at, 0, line(opened.at, null));
  }
  const List = ordered ? "ol" : "ul";
  return (
    <div
      data-field={field}
      data-pattern="lines"
      data-open={opened === null ? undefined : ""}
      className="flex flex-col items-start gap-1"
    >
      <List aria-label={fieldLabel(name)} className="flex w-full flex-col">
        {rows}
      </List>
      <button
        ref={addRef}
        type="button"
        className={buttonClasses({ variant: "quiet", size: "sm", className: "-ml-3" })}
        data-testid="edit-add-row"
        onClick={() => open(lineField(field, lines.length, true))}
      >
        <Plus className="size-4" strokeWidth={2} aria-hidden />
        {addLabel}
      </button>
    </div>
  );
}

/** The cursor there, in an input of the open line. */
function placeCaret(input: HTMLInputElement | HTMLTextAreaElement, at: number): void {
  input.focus({ preventScroll: true });
  input.setSelectionRange(at, at);
}

function DirectLine<T>({
  field: list,
  at,
  was,
  ordered,
  columns,
  build,
  edit,
  messages,
  refuse,
  readPasted,
  lineName,
  divided = true,
  beside,
  under,
  addButton,
}: DirectLinesProps<T> & { at: number; was: T | null; addButton(): HTMLElement | null }) {
  const { open: openThis } = useDirectEdit();
  const { applyEdit, tell } = useFieldTools();
  const messageId = useId();
  const field = lineField(list, at, was === null);
  /** The line the typing started from: a sync may move the others meanwhile. */
  const opened = useRef(was);
  const placed = useRef(false);
  const reads = useRef<(HTMLElement | null)[]>([]);
  /** Pasted lines already saved: a second save must not add them again. */
  const pasted = useRef<string | null>(null);

  const changeOf = (text: string): LineChange<T> => {
    const [next = null, ...more] = splitLines(text)
      .map((line) => build(splitParts(line, columns.length).map((part) => part.trim())))
      .filter((line) => line !== null);
    return { at, was: opened.current, next, ...(more.length === 0 ? {} : { more }) };
  };

  const typed = useTypedField({
    field,
    stored: joinParts(columns.map((column) => (was === null ? "" : column.text(was)))),
    copies: false,
    refused: "keep",
    refuse: (text) => refuse?.(changeOf(text)) ?? null,
    async save(text) {
      if (pasted.current === text) return null;
      const change = changeOf(text);
      const applied = await applyEdit(edit(change));
      // Saved in the background, then changed again: the line is now this one.
      if (applied !== null) opened.current = change.next;
      if (change.more !== undefined) pasted.current = text;
      return applied;
    },
    onSaved: ({ is, undo, note }) => {
      const lines = splitLines(is);
      const gone = allBlank(splitParts(is, columns.length));
      const one = gone ? messages.removed : was === null ? messages.added : messages.changed;
      const added = lines.length - (was === null ? 0 : 1);
      const said = lines.length > 1 ? (messages.several?.(added) ?? one) : one;
      tell(undo, said, note);
    },
    returnFocus: was === null ? addButton : undefined,
  });
  const { open, root } = typed;
  if (!open) {
    placed.current = false;
    pasted.current = null;
  }
  if (!typed.touched) opened.current = was;
  const [shown = "", ...more] = splitLines(typed.text);
  const texts = splitParts(shown, columns.length);

  /** The cursor where the words were touched, in the tap's own task: iOS needs it there. */
  const openWhere = (point: Point, target: EventTarget) => {
    const touched = reads.current.findIndex(
      (read) => read !== null && target instanceof Node && read.contains(target),
    );
    // Beside the words: after the last ones.
    const column = touched === -1 ? columns.length - 1 : touched;
    const read = reads.current[column] ?? null;
    const caret = read === null ? 0 : offsetAtPoint(read, point);
    typed.openHere();
    const inputs = root.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      "[data-testid=edit-input]",
    );
    const input = inputs?.[column];
    if (input !== undefined) placeCaret(input, caret);
  };

  const leaveFirst: LineTools<T>["leaveFirst"] = async (task, { drop = false } = {}) => {
    if (open) {
      if (drop && (refuse?.(changeOf(typed.text)) ?? null) !== null) typed.revert();
      const outcome = await getOpenField()?.leave();
      if (outcome?.kind === "kept") return;
    }
    if (opened.current !== null) task(opened.current);
  };

  const goesOn = (column: Column<T>) => column.lines === "one" || column.returns === "next";
  const breaksLine = useRef(false);
  /** Return: this line is saved by the opening of the next one, in the key's own task. */
  const nextLine = () => {
    if (allBlank(texts)) typed.leave("key");
    else openThis(lineField(list, at + 1, true));
  };

  // Android's Return has no key.
  const nextRef = useRef(nextLine);
  nextRef.current = nextLine;
  const everyGoesOn = columns.every(goesOn);
  useEffect(() => {
    const box = root.current;
    if (!open || !everyGoesOn || box === null) return;
    const onBeforeInput = (event: InputEvent) => {
      if (!insertsLineBreak(event) || breaksLine.current) return;
      event.preventDefault();
      nextRef.current();
    };
    box.addEventListener("beforeinput", onBeforeInput);
    return () => box.removeEventListener("beforeinput", onBeforeInput);
  }, [open, everyGoesOn, root]);

  const onPaste = (
    event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    index: number,
  ) => {
    const { selectionStart, selectionEnd, value } = event.currentTarget;
    const whole = (line: string) => columns.map((_, at) => (at === columns.length - 1 ? line : ""));
    const lines = pastedLines(
      event.clipboardData.getData("text/plain"),
      {
        texts,
        column: index,
        from: selectionStart ?? value.length,
        to: selectionEnd ?? value.length,
      },
      readPasted ?? whole,
    );
    if (lines === null) return;
    event.preventDefault();
    typed.type(joinLines([...lines.map(joinParts), ...more]));
    typed.leave("key");
  };

  const read = (
    <ReadGround onOpen={openWhere} className="items-start! gap-x-3 py-2.5">
      {columns.map((column, index) => (
        <span
          key={column.name}
          ref={(node) => {
            reads.current[index] = node;
          }}
          className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${
            column.readClass ?? (columns.length > 1 && index === 0 ? "text-sourdine" : "")
          }`}
        >
          {texts[index]}
        </span>
      ))}
    </ReadGround>
  );

  return (
    <li
      className={`direct-edit flex gap-2 ${divided ? "border-t border-trait first:border-t-0" : ""}`}
      data-field={field}
      data-open={open ? "" : undefined}
    >
      {ordered ? (
        <span
          aria-hidden
          className="min-w-6 shrink-0 pt-2.5 font-display font-bold text-sourdine tabular-nums"
        >
          {at + 1}
        </span>
      ) : null}
      <div ref={typed.root} className="min-w-0 flex-1">
        {open ? (
          <div className="flex flex-wrap gap-2 py-1">
            {columns.map((column, index) => {
              const Tag = column.lines === "one" ? "input" : "textarea";
              const last = index === columns.length - 1;
              return (
                <Tag
                  key={column.name}
                  {...inputProps(typed, messageId)}
                  className={fieldClasses({
                    className:
                      column.lines === "many"
                        ? "field-sizing-content w-full resize-none py-2"
                        : last
                          ? "min-w-0 flex-[1_1_8rem]"
                          : "w-28",
                  })}
                  enterKeyHint={goesOn(column) ? "next" : undefined}
                  aria-label={fieldLabel(column.name)}
                  placeholder={fieldLabel(column.name)}
                  value={texts[index]}
                  onFocus={(event) => {
                    if (index === 0 && !placed.current) caretAtEnd(event);
                    placed.current = true;
                  }}
                  onPaste={(event) => onPaste(event, index)}
                  onChange={(event) => {
                    const next = [...texts];
                    next[index] = event.currentTarget.value;
                    typed.type(joinLines([joinParts(next), ...more]));
                  }}
                  onKeyDown={(event) => {
                    breaksLine.current = column.lines === "many" && event.shiftKey;
                    const composing = event.nativeEvent.isComposing || event.keyCode === 229;
                    const returned = event.key === "Enter" && goesOn(column) && !composing;
                    if (!returned) return typed.onKeyDown(event, column.lines);
                    if (breaksLine.current) return;
                    event.preventDefault();
                    event.stopPropagation();
                    // In the key's own task, so the keyboard stays.
                    nextLine();
                  }}
                />
              );
            })}
          </div>
        ) : (
          <>
            {beside === undefined || was === null ? (
              read
            ) : (
              // They go under the words when large text leaves these no room.
              <div className="flex flex-wrap justify-end gap-x-2">
                <div className="min-w-0 flex-[1_1_9rem]">{read}</div>
                {beside(was, at)}
              </div>
            )}
            <FieldButton
              name={lineName?.(at) ?? texts.filter(Boolean).join(" ")}
              onOpen={typed.openHere}
            />
          </>
        )}
        <FieldMessage id={messageId} typed={typed} />
        {under === undefined || was === null ? null : (
          // Its buttons are the open line's own: the keyboard stays, and Échap still ends the typing.
          <div
            onMouseDown={open ? (event) => event.preventDefault() : undefined}
            onKeyDown={open ? (event) => typed.onKeyDown(event, "many") : undefined}
          >
            {under(was, at, { open, leaveFirst })}
          </div>
        )}
      </div>
    </li>
  );
}
