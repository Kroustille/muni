"use client";

import { useId, useRef, type ReactNode } from "react";

import type { FieldEdit } from "@/application/direct-edit/types";
import { fieldClasses } from "@/components/ui/field-styles";

import { useFieldTools } from "./direct-edit-scope";
import { fieldLabel } from "./direct-text-logic";
import { FieldButton } from "./field-button";
import { allBlank, joinParts, saidOf, splitParts, type SavedMessages } from "./typed-field-logic";
import { caretAtEnd, FieldMessage, inputProps, ReadGround } from "./typed-field-parts";
import { useTypedField } from "./use-typed-field";

export type PairPart = {
  value: string;
  /** « le numéro du tome » */
  name: string;
  inputMode?: "text" | "numeric";
  suggestions?: readonly string[];
};

export type DirectPairProps = {
  field: string;
  /** « la série » */
  name: string;
  first: PairPart;
  second: PairPart;
  /** How the two read together. */
  children: ReactNode;
  /** `error`: why these two can't be saved together (a number without a name). */
  edit(first: string, second: string): FieldEdit | { error: string };
  messages: SavedMessages;
};

/**
 * Two values that only make sense together (028 FR-016): a série and its tome, a saga and its
 * order. Side by side, moving from one to the other isn't leaving; both are saved in one edit.
 */
export function DirectPair({
  field,
  name,
  first,
  second,
  children,
  edit,
  messages,
}: DirectPairProps): ReactNode {
  const { applyEdit, tell } = useFieldTools();
  const id = useId();
  const messageId = `${id}-message`;
  /** The opening puts the cursor after the name; later touches put it where they are. */
  const placed = useRef(false);
  const parts = [first, second];
  const stored = joinParts([first.value, second.value]);
  const editOf = (text: string) => {
    const [one = "", two = ""] = splitParts(text, 2).map((part) => part.trim());
    return edit(one, two);
  };

  const typed = useTypedField({
    field,
    stored,
    copies: true,
    refused: "keep",
    refuse(text) {
      const read = editOf(text);
      return "error" in read ? read.error : null;
    },
    async save(text) {
      const read = editOf(text);
      return "error" in read ? null : applyEdit(read);
    },
    onSaved: ({ was, is, undo, note }) =>
      tell(undo, saidOf(messages, splitParts(was, 2), splitParts(is, 2)), note),
  });
  const { open } = typed;
  if (!open) placed.current = false;
  if (!open && typed.notice === null && allBlank(parts.map((part) => part.value))) return null;

  const texts = splitParts(typed.text, 2);
  const input = (index: 0 | 1) => {
    const part = parts[index]!;
    const suggested = part.suggestions !== undefined && part.suggestions.length > 0;
    return (
      <>
        <input
          {...inputProps(typed, messageId)}
          className={fieldClasses({
            invalid: typed.notice !== null,
            className: index === 0 ? "min-w-32 flex-1" : "w-24",
          })}
          enterKeyHint="done"
          inputMode={part.inputMode ?? "text"}
          aria-label={fieldLabel(part.name)}
          placeholder={fieldLabel(part.name)}
          list={suggested ? `${id}-${index}` : undefined}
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
          onKeyDown={(event) => typed.onKeyDown(event)}
        />
        {suggested ? (
          <datalist id={`${id}-${index}`}>
            {part.suggestions!.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        ) : null}
      </>
    );
  };

  return (
    <div
      ref={typed.root}
      className="direct-edit"
      data-field={field}
      data-pattern="pair"
      data-open={open ? "" : undefined}
    >
      {open ? (
        // One above the other under large system text (200 %).
        <div role="group" aria-label={fieldLabel(name)} className="flex flex-wrap gap-2">
          {input(0)}
          {input(1)}
        </div>
      ) : (
        <>
          <ReadGround onOpen={typed.openHere}>{children}</ReadGround>
          <FieldButton name={name} onOpen={typed.openHere} />
        </>
      )}
      <FieldMessage id={messageId} typed={typed} />
    </div>
  );
}
