"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import type { FieldEdit } from "@/application/direct-edit/types";
import { fieldClasses } from "@/components/ui/field-styles";

import { useFieldTools } from "./direct-edit-scope";
import { fieldLabel } from "./direct-text-logic";
import { FieldButton } from "./field-button";
import { getOpenField } from "./open-field";
import { PairWords } from "./pair-words";
import { lineAt } from "./read-words";
import { allBlank, joinParts, saidOf, splitParts, type SavedMessages } from "./typed-field-logic";
import { caretAtEnd, FieldMessage, inputProps, ReadGround } from "./typed-field-parts";
import { useTypedField } from "./use-typed-field";

export type PairPart = {
  value: string;
  /** « le numéro du tome » */
  name: string;
  inputMode?: "text" | "numeric";
  suggestions?: readonly string[];
  /**
   * On the first part, a long text (its classes): edited in the very place it is read, Return makes
   * a line, and the second part goes under it.
   */
  words?: string;
  /** On the second part of a long text: « p. », drawn before its input, never in its value. */
  mark?: string;
};

export type DirectPairProps = {
  field: string;
  /** « la série » */
  name: string;
  first: PairPart;
  second: PairPart;
  /** How the two read together. Under `words`, how the second one reads (null: nothing). */
  children: ReactNode | ((second: string) => ReactNode);
  /**
   * `error`: why these two can't be saved together (a number without a name). The field stays open
   * on it, or closes on the stored values with `giveBack` (a required text, emptied).
   */
  edit(first: string, second: string): FieldEdit | { error: string; giveBack?: true };
  messages: SavedMessages;
  /** Drawn around the two `words` parts, read or edited: a left rule. */
  frame?(parts: ReactNode): ReactNode;
  /**
   * « Supprimer », under the open pair. What was typed is saved first, for « Annuler ». `byKey`: the
   * button had the focus, which must go somewhere; a finger leaves it in the text.
   */
  onRemove?(byKey: boolean): Promise<void>;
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
  frame = (shown) => shown,
  onRemove,
}: DirectPairProps): ReactNode {
  const { applyEdit, tell } = useFieldTools();
  const id = useId();
  const messageId = `${id}-message`;
  /** The opening puts the cursor after the name; later touches put it where they are. */
  const placed = useRef(false);
  const parts = [first, second];
  const latest = joinParts([first.value, second.value]);
  /** Saved, but not read back from the device yet: the old words must not flash. */
  const [ahead, setAhead] = useState<{ from: string; to: string } | null>(null);
  useEffect(() => setAhead(null), [latest]);
  const stored = ahead !== null && ahead.from === latest ? ahead.to : latest;
  const readRef = useRef<HTMLElement>(null);
  const editOf = (text: string) => {
    const [one = "", two = ""] = splitParts(text, 2).map((part) => part.trim());
    return edit(one, two);
  };

  const typed = useTypedField({
    field,
    stored,
    copies: true,
    refused(text) {
      const read = editOf(text);
      return "error" in read && read.giveBack ? "give_back" : "keep";
    },
    refuse(text) {
      const read = editOf(text);
      return "error" in read ? read.error : null;
    },
    async save(text) {
      const read = editOf(text);
      if ("error" in read) return null;
      const applied = await applyEdit(read);
      if (applied !== null)
        setAhead({ from: latest, to: joinParts(splitParts(text, 2).map((part) => part.trim())) });
      return applied;
    },
    onSaved: ({ was, is, undo, note }) =>
      tell(undo, saidOf(messages, splitParts(was, 2), splitParts(is, 2)), note),
    gone: messages.gone,
    caretLine: (input) =>
      input instanceof HTMLTextAreaElement && readRef.current !== null
        ? lineAt(readRef.current, input.selectionEnd)
        : null,
  });
  const { open } = typed;
  if (!open) placed.current = false;
  if (!open && typed.notice === null && allBlank(parts.map((part) => part.value))) return null;

  const texts = splitParts(typed.text, 2);
  const typePart = (index: 0 | 1, value: string) =>
    typed.type(joinParts(index === 0 ? [value, texts[1]!] : [texts[0]!, value]));
  /** « Au bar du drugstore »: a text has the whole line; a number keeps its small box. */
  const underWords = first.words !== undefined && second.inputMode !== "numeric";
  const input = (index: 0 | 1) => {
    const part = parts[index]!;
    const suggested = part.suggestions !== undefined && part.suggestions.length > 0;
    return (
      <>
        <input
          {...inputProps(typed, messageId)}
          className={fieldClasses({
            invalid: typed.notice !== null,
            className: index === 0 ? "min-w-0 flex-[1_1_8rem]" : underWords ? "w-full" : "w-24",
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
          onChange={(event) => typePart(index, event.currentTarget.value)}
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

  const read = typeof children === "function" ? children(texts[1]!) : children;

  if (first.words !== undefined) {
    const remove = async () => {
      const byKey = document.activeElement?.matches("[data-testid=edit-remove]") ?? false;
      // What can't be saved goes with the rest.
      if ("error" in editOf(typed.text)) typed.revert();
      await getOpenField()?.leave();
      await onRemove?.(byKey);
    };
    return (
      <PairWords
        field={field}
        name={name}
        part={{ ...first, words: first.words }}
        text={texts[0]!}
        typed={typed}
        readRef={readRef}
        messageId={messageId}
        onType={(value) => typePart(0, value)}
        second={open ? input(1) : read}
        mark={second.mark}
        frame={frame}
        onRemove={onRemove && (() => void remove())}
      />
    );
  }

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
        <div className="flex flex-wrap gap-2">
          {input(0)}
          {input(1)}
        </div>
      ) : (
        <>
          <ReadGround onOpen={typed.openHere}>{read}</ReadGround>
          <FieldButton name={name} onOpen={typed.openHere} />
        </>
      )}
      <FieldMessage id={messageId} typed={typed} />
    </div>
  );
}
