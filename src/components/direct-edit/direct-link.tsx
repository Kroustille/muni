"use client";

import { useId, useRef, type ReactNode } from "react";

import type { FieldEdit } from "@/application/direct-edit/types";
import { Button } from "@/components/ui/Button";
import { fieldClasses } from "@/components/ui/field-styles";
import { t } from "@/i18n";

import { useFieldTools } from "./direct-edit-scope";
import { fieldLabel } from "./direct-text-logic";
import { saidOf } from "./typed-field-logic";
import { caretAtEnd, FieldMessage, inputProps } from "./typed-field-parts";
import { useTypedField } from "./use-typed-field";

export type DirectLinkProps = {
  field: string;
  /** « le lien » */
  name: string;
  url: string | null;
  /** The button or link that opens it. */
  children: ReactNode;
  edit(url: string | null): FieldEdit;
  /** What is expected of an address, or null when this one is valid. */
  check(text: string): string | null;
  messages: { changed: string; added: string; removed: string };
};

/** A web link opens by itself (028 FR-006); « Changer », after it, edits it in place. */
export function DirectLink({
  field,
  name,
  url,
  children,
  edit,
  check,
  messages,
}: DirectLinkProps): ReactNode {
  const { applyEdit, tell } = useFieldTools();
  const messageId = useId();
  const placed = useRef(false);
  const typed = useTypedField({
    field,
    stored: url ?? "",
    copies: true,
    refused: "keep",
    refuse: (text) => (text.trim() === "" ? null : check(text.trim())),
    save: (text) => applyEdit(edit(text.trim() || null)),
    onSaved: ({ was, is, undo, note }) => tell(undo, saidOf(messages, [was], [is]), note),
  });
  const { open } = typed;
  if (!open) placed.current = false;
  if (!open && url === null && typed.notice === null) return null;

  return (
    <div ref={typed.root} data-field={field} data-pattern="link" data-open={open ? "" : undefined}>
      {open ? (
        <input
          {...inputProps(typed, messageId)}
          className={fieldClasses({ invalid: typed.notice !== null, className: "w-full" })}
          inputMode="url"
          enterKeyHint="done"
          autoCapitalize="none"
          spellCheck={false}
          aria-label={fieldLabel(name)}
          value={typed.text}
          onFocus={(event) => {
            if (!placed.current) caretAtEnd(event);
            placed.current = true;
          }}
          onChange={(event) => typed.type(event.currentTarget.value)}
          onKeyDown={(event) => typed.onKeyDown(event)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-x-2">
          {children}
          {/* The scope gives the focus back to the field's button: here it is « Changer ». */}
          <span data-testid="edit-change" className="inline-flex">
            <Button variant="quiet" size="sm" data-testid="edit-open" onClick={typed.openHere}>
              <span>
                {t("edit.change")}
                <span className="sr-only"> {name}</span>
              </span>
            </Button>
          </span>
        </div>
      )}
      <FieldMessage id={messageId} typed={typed} />
    </div>
  );
}
