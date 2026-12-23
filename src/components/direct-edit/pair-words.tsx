"use client";

import { useRef, type MouseEvent, type ReactNode, type RefObject } from "react";

import { Button } from "@/components/ui/Button";
import { t } from "@/i18n";

import type { PairPart } from "./direct-pair";
import { fieldLabel, mirrored } from "./direct-text-logic";
import { FieldButton } from "./field-button";
import { offsetAtPoint } from "./read-words";
import { FieldMessage, inputProps, useGround } from "./typed-field-parts";
import type { TypedField } from "./use-typed-field";

const keepsKeyboard = (event: { preventDefault(): void }) => event.preventDefault();

/**
 * A citation and its page (028 FR-016): the words are edited in the very place they are read,
 * between their guillemets, and the page right under them. A tap on the page puts the cursor there.
 */
export function PairWords({
  field,
  name,
  part,
  text,
  typed,
  readRef,
  messageId,
  onType,
  second,
  mark,
  frame,
  onRemove,
}: {
  field: string;
  name: string;
  part: PairPart & { words: string };
  text: string;
  typed: TypedField;
  readRef: RefObject<HTMLElement | null>;
  messageId: string;
  onType(text: string): void;
  /** Its input while open, else how it reads. */
  second: ReactNode;
  /** « p. », before its input: the field has its label, so it is for the eyes only. */
  mark?: string;
  frame(parts: ReactNode): ReactNode;
  onRemove?: () => void;
}) {
  const { open, root } = typed;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const secondRef = useRef<HTMLDivElement>(null);
  /** In the tap's own task: iOS shows the keyboard for nothing else. */
  const openSecond = () => {
    typed.openHere();
    const inputs = root.current?.querySelectorAll<HTMLElement>("[data-testid=edit-input]");
    inputs?.[1]?.focus({ preventScroll: true });
  };
  const ground = useGround((at, target) => {
    if (target instanceof Node && secondRef.current?.contains(target)) openSecond();
    else if (readRef.current !== null) typed.openAt(offsetAtPoint(readRef.current, at));
  });
  // The guillemets stay drawn while the words are typed, so nothing moves.
  const words = `${part.words} direct-edit-text direct-edit-quoted`;

  return (
    <div
      ref={root}
      className="direct-edit"
      data-field={field}
      data-pattern="pair"
      data-open={open ? "" : undefined}
    >
      {frame(
        <>
          <div
            className="direct-edit-ground"
            {...(open
              ? {
                  // The ground is taller than a line: a tap beside the words keeps the cursor.
                  onMouseDown: (event: MouseEvent) => {
                    if (event.target !== inputRef.current) event.preventDefault();
                  },
                }
              : ground)}
          >
            <div className="direct-edit-box">
              <blockquote
                ref={(node) => {
                  readRef.current = node;
                }}
                className={words}
                data-testid="edit-read"
              >
                <span data-around="">{"«\u00a0"}</span>
                {open ? mirrored(text) : text}
                {text === "" ? null : <span data-around="">{"\u00a0»"}</span>}
              </blockquote>
              {open ? (
                <textarea
                  ref={inputRef}
                  {...inputProps(typed, messageId)}
                  className={`${words} placeholder:text-sourdine`}
                  rows={1}
                  aria-label={fieldLabel(part.name)}
                  placeholder={fieldLabel(part.name)}
                  value={text}
                  onChange={(event) => onType(event.currentTarget.value)}
                  onKeyDown={(event) => typed.onKeyDown(event, "many")}
                />
              ) : null}
            </div>
            {open || second === null ? null : <div ref={secondRef}>{second}</div>}
          </div>
          {open ? (
            <div className="flex items-center gap-2 pt-2.5">
              {mark === undefined ? null : (
                <span
                  aria-hidden
                  className="text-[0.8125rem] font-medium text-sourdine"
                  onMouseDown={keepsKeyboard}
                >
                  {mark}
                </span>
              )}
              {second}
            </div>
          ) : null}
        </>,
      )}
      {open ? null : <FieldButton name={name} onOpen={typed.openHere} />}
      <FieldMessage id={messageId} typed={typed} />
      {open ? (
        <div
          className="flex flex-wrap items-center justify-between gap-x-2"
          // Between « Supprimer » and « OK »: neither, and the keyboard stays.
          onMouseDown={keepsKeyboard}
          onKeyDown={(event) => typed.onKeyDown(event, "many")}
        >
          {onRemove ? (
            <Button
              variant="quiet"
              size="sm"
              className="text-sourdine!"
              data-testid="edit-remove"
              onMouseDown={keepsKeyboard}
              onClick={onRemove}
            >
              <span>
                {t("action.delete")}
                <span className="sr-only"> {name}</span>
              </span>
            </Button>
          ) : null}
          <Button
            variant="quiet"
            size="sm"
            className="ml-auto"
            data-testid="edit-ok"
            // Tab goes on to leave the citation; the keyboard ends it with Échap.
            tabIndex={-1}
            onMouseDown={keepsKeyboard}
            onClick={() => typed.leave("key")}
          >
            {t("edit.ok")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
