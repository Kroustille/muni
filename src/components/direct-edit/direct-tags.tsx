"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { textFingerprint } from "@/application/direct-edit/text-rules";
import type { LeaveOutcome } from "@/application/direct-edit/text-session";
import { EditTargetGoneError, type FieldEdit } from "@/application/direct-edit/types";
import { useHideBottomNav } from "@/components/nav-visibility";
import { choiceChipClasses, filterChipClasses } from "@/components/ui/chip-styles";
import { fieldClasses } from "@/components/ui/field-styles";
import { t } from "@/i18n";

import { useDirectEditBackend } from "./direct-edit-backend";
import { useDirectEdit, useFieldTools } from "./direct-edit-scope";
import { endsTyping, fieldLabel } from "./direct-text-logic";
import { FieldButton } from "./field-button";
import { suggestedTags, withoutTag, withTag } from "./typed-field-logic";
import { ReadGround } from "./typed-field-parts";
import { useLeaving } from "./use-leaving";

export type DirectTagsProps = {
  field: string;
  /** « les tags » */
  name: string;
  tags: readonly string[];
  suggestions: readonly string[];
  edit(change: (current: readonly string[]) => string[]): FieldEdit;
  messages: { changed: string };
};

/** On several lines when it must: the corners of one line of 44 px, which leave the words whole. */
const LONG_TAG = "max-w-full rounded-[1.375rem]! py-1.5";

/** Pressing it keeps the focus, and the keyboard, in the field. */
const keepFocus = (event: { preventDefault(): void }) => event.preventDefault();

/**
 * Tags (028 FR-006): chips, then the same chips with « × » and a field with suggestions. Each
 * addition or removal is saved at once; a tag half typed is added on leaving.
 */
export function DirectTags({
  field,
  name,
  tags,
  suggestions,
  edit,
  messages,
}: DirectTagsProps): ReactNode {
  const { owner, openField, open: openThis, shut } = useDirectEdit();
  const { resumed, applyEdit, tell } = useFieldTools();
  const backend = useDirectEditBackend();
  const open = openField === field;
  const ref = { owner, field };
  const messageId = useId();
  const root = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  /** What is typed, for the ways out that come before the next render. */
  const typed = useRef("");

  const type = (next: string) => {
    typed.current = next;
    setDraft(next);
    setProblem(null);
    const unfinished = backend.unfinished();
    if (next.trim() === "") unfinished.forget(ref);
    else unfinished.keep(ref, next, textFingerprint(""));
  };

  // « Reprendre »: the tag found again after a crash.
  useEffect(() => {
    if (open && resumed !== undefined) type(resumed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resumed]);

  const save = async (change: (current: readonly string[]) => string[]): Promise<LeaveOutcome> => {
    try {
      const applied = await applyEdit(edit(change));
      if (applied !== null) tell(applied.undo, messages.changed);
      return { kind: "unchanged" };
    } catch (error) {
      const gone = error instanceof EditTargetGoneError;
      setProblem(t(gone ? "edit.gone" : "edit.failed"));
      return { kind: "kept", reason: gone ? "gone" : "failed", error };
    }
  };

  /** The field is free at once for the next tag; the words come back if it couldn't be saved. */
  const add = async (raw: string): Promise<LeaveOutcome> => {
    if (raw.trim() === "") return { kind: "unchanged" };
    typed.current = "";
    setDraft("");
    const outcome = await save((current) => withTag(current, raw));
    if (outcome.kind !== "kept") {
      if (typed.current === "") backend.unfinished().forget(ref);
    } else if (typed.current === "") {
      typed.current = raw;
      setDraft(raw);
    }
    return outcome;
  };

  const { leave } = useLeaving({
    active: open,
    fieldRef: ref,
    root,
    leave: () => add(typed.current),
    // A tag half typed isn't one yet: its words are kept, and added on leaving.
    checkpoint: () => {
      backend.unfinished().flush();
      return Promise.resolve();
    },
    stuck: () => false,
    onLeft: (outcome, by) => {
      if (outcome.kind !== "kept") shut(field, { focus: by === "key" });
    },
  });
  useHideBottomNav(open, { keepRoom: true });

  if (!open && tags.length === 0 && problem === null) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const { key, keyCode } = event;
    if (!endsTyping({ key, keyCode, isComposing: event.nativeEvent.isComposing }, "one")) return;
    event.preventDefault();
    event.stopPropagation();
    // Return adds the tag and waits for the next one; on an empty field, it ends.
    if (key === "Enter" && typed.current.trim() !== "") void add(typed.current);
    else leave("key");
  };
  const suggested = suggestedTags(suggestions, tags, draft);

  return (
    <div
      ref={root}
      className="direct-edit"
      data-field={field}
      data-pattern="tags"
      data-open={open ? "" : undefined}
    >
      {open ? (
        <div className="flex flex-col gap-2">
          {tags.length === 0 ? null : (
            <ul aria-label={fieldLabel(name)} className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <li key={tag} className="max-w-full">
                  <button
                    type="button"
                    className={filterChipClasses(true, `${LONG_TAG} pr-2`)}
                    aria-label={t("edit.tag.remove", { tag })}
                    data-testid="edit-tag-remove"
                    onMouseDown={keepFocus}
                    onClick={() => {
                      // The chip goes: the focus must not go with it.
                      inputRef.current?.focus({ preventScroll: true });
                      void save((current) => withoutTag(current, tag));
                    }}
                  >
                    <span className="min-w-0 text-left [overflow-wrap:anywhere] hyphens-auto">
                      {tag}
                    </span>
                    <X className="size-4 shrink-0" strokeWidth={2} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={inputRef}
            className={fieldClasses({ invalid: problem !== null, className: "w-full" })}
            data-testid="edit-input"
            autoComplete="off"
            enterKeyHint="done"
            aria-label={t("books.tags.add")}
            placeholder={t("books.tags.add")}
            aria-describedby={problem === null ? undefined : messageId}
            value={draft}
            onChange={(event) => type(event.currentTarget.value)}
            onKeyDown={onKeyDown}
          />
          {suggested.length === 0 ? null : (
            <ul aria-label={t("edit.tag.suggestions")} className="flex flex-wrap gap-2">
              {suggested.map((tag) => (
                <li key={tag} className="max-w-full">
                  <button
                    type="button"
                    className={choiceChipClasses(false, LONG_TAG)}
                    data-testid="edit-tag-suggestion"
                    onMouseDown={keepFocus}
                    onClick={() => {
                      inputRef.current?.focus({ preventScroll: true });
                      void add(tag);
                    }}
                  >
                    <span className="min-w-0 text-left [overflow-wrap:anywhere] hyphens-auto">
                      {tag}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <>
          <ReadGround onOpen={() => openThis(field)} className="gap-2">
            {tags.map((tag) => (
              <span
                key={tag}
                className="max-w-full rounded-2xl bg-plume-pale px-3 py-1 text-sm font-semibold text-plume [overflow-wrap:anywhere] hyphens-auto"
              >
                {tag}
              </span>
            ))}
          </ReadGround>
          <FieldButton name={name} value={tags.join(", ")} onOpen={() => openThis(field)} />
        </>
      )}
      {problem === null ? null : (
        <p
          id={messageId}
          role="alert"
          data-testid="edit-message"
          className="pt-1 text-sm font-medium text-erreur"
        >
          {problem}
        </p>
      )}
    </div>
  );
}
