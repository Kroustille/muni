"use client";

import { Plus } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";

import type { LineChange } from "@/application/direct-edit/line-change";
import type { FieldEdit } from "@/application/direct-edit/types";
import { buttonClasses } from "@/components/ui/button-styles";
import { fieldClasses } from "@/components/ui/field-styles";
import { t } from "@/i18n";

import { useDirectEdit, useFieldTools } from "./direct-edit-scope";
import { fieldLabel } from "./direct-text-logic";
import { FieldButton } from "./field-button";
import { allBlank, joinParts, lineField, openLine, splitParts } from "./typed-field-logic";
import { caretAtEnd, FieldMessage, inputProps, ReadGround } from "./typed-field-parts";
import { useTypedField } from "./use-typed-field";

type Column<T> = { name: string; text(line: T): string; lines: "one" | "many" };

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
  messages: { changed: string; added: string; removed: string };
};

/**
 * Ingredients, steps, a setlist (028 FR-006): a tap opens that line only. Return, on lines of one
 * line, saves it and opens a new one below. An emptied line goes.
 */
export function DirectLines<T>(props: DirectLinesProps<T>): ReactNode {
  const { field, name, lines, ordered, addLabel } = props;
  const { openField, open } = useDirectEdit();
  const addRef = useRef<HTMLButtonElement>(null);
  const opened = openLine(field, openField);
  const line = (at: number, was: T | null) => (
    <DirectLine
      key={lineField(field, at, was === null)}
      {...props}
      at={at}
      was={was}
      addButton={() => addRef.current}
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

function DirectLine<T>({
  field: list,
  at,
  was,
  ordered,
  columns,
  build,
  edit,
  messages,
  addButton,
}: DirectLinesProps<T> & { at: number; was: T | null; addButton(): HTMLElement | null }) {
  const { open: openThis } = useDirectEdit();
  const { applyEdit, tell } = useFieldTools();
  const messageId = useId();
  const field = lineField(list, at, was === null);
  /** The line the typing started from: a sync may move the others meanwhile. */
  const opened = useRef(was);
  const placed = useRef(false);

  const typed = useTypedField({
    field,
    stored: joinParts(columns.map((column) => (was === null ? "" : column.text(was)))),
    copies: false,
    refused: "keep",
    refuse: () => null,
    async save(text) {
      const next = build(splitParts(text, columns.length).map((part) => part.trim()));
      const applied = await applyEdit(edit({ at, was: opened.current, next }));
      // Saved in the background, then changed again: the line is now this one.
      if (applied !== null) opened.current = next;
      return applied;
    },
    onSaved: ({ is, undo, note }) => {
      const gone = allBlank(splitParts(is, columns.length));
      const said = gone ? messages.removed : was === null ? messages.added : messages.changed;
      tell(undo, said, note);
    },
    returnFocus: was === null ? addButton : undefined,
  });
  const { open } = typed;
  if (!open) placed.current = false;
  if (!typed.touched) opened.current = was;
  const texts = splitParts(typed.text, columns.length);

  return (
    <li
      className="direct-edit flex gap-2 border-t border-trait py-1 first:border-t-0"
      data-field={field}
      data-open={open ? "" : undefined}
    >
      {ordered ? (
        <span aria-hidden className="flex min-h-11 min-w-5 items-center text-sourdine tabular-nums">
          {t("edit.lineNumber", { number: at + 1 })}
        </span>
      ) : null}
      <div ref={typed.root} className="min-w-0 flex-1">
        {open ? (
          <div className="flex flex-wrap gap-2">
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
                        ? "field-sizing-content w-full py-2"
                        : last
                          ? "min-w-0 flex-[1_1_8rem]"
                          : "w-28",
                  })}
                  enterKeyHint={column.lines === "one" ? "next" : undefined}
                  aria-label={fieldLabel(column.name)}
                  placeholder={fieldLabel(column.name)}
                  value={texts[index]}
                  onFocus={(event) => {
                    if (index === 0 && !placed.current) caretAtEnd(event);
                    placed.current = true;
                  }}
                  onChange={(event) => {
                    const next = [...texts];
                    next[index] = event.currentTarget.value;
                    typed.type(joinParts(next));
                  }}
                  onKeyDown={(event) => {
                    const composing = event.nativeEvent.isComposing || event.keyCode === 229;
                    const nextLine = event.key === "Enter" && column.lines === "one" && !composing;
                    if (!nextLine || allBlank(texts)) return typed.onKeyDown(event, column.lines);
                    // In the key's own task, so the keyboard stays: opening the next one leaves this one.
                    event.preventDefault();
                    openThis(lineField(list, at + 1, true));
                  }}
                />
              );
            })}
          </div>
        ) : (
          <>
            <ReadGround onOpen={typed.openHere} className="gap-x-2">
              {columns.map((column, index) => (
                <span
                  key={column.name}
                  className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${
                    columns.length > 1 && index === 0 ? "text-sourdine" : ""
                  }`}
                >
                  {texts[index]}
                </span>
              ))}
            </ReadGround>
            <FieldButton name={texts.filter(Boolean).join(" ")} onOpen={typed.openHere} />
          </>
        )}
        <FieldMessage id={messageId} typed={typed} />
      </div>
    </li>
  );
}
