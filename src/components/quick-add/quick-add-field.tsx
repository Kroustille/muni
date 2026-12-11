"use client";

import {
  useEffect,
  useLayoutEffect,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";

import {
  flattenPastedText,
  returnKeyAction,
  type QuickAddChip,
  type ReturnKeyAction,
} from "@/application/quick-add/quick-add-query";
import { t } from "@/i18n";

import { markIdeaCaptureReady } from "./idea-capture-marks";

/** 24 px lines, 12 px padding above and below: one line is 48 px, six lines 168 px. */
const LINE_PX = 24;
const PADDING_PX = 24;
const MAX_LINES = 6;
const MAX_HEIGHT_PX = LINE_PX * MAX_LINES + PADDING_PX;

export const QUICK_ADD_IDEA_HINT_ID = "quick-add-idea-hint";

export type QuickAddReturn = Extract<ReturnKeyAction, { type: "save" | "add" }>;

/**
 * The quick-add field (021 FR-003, FR-004, research R4): one text area for every chip, so
 * switching to « Idée » never remounts it (focus, keyboard and dictation stay). It grows from one
 * to six lines, then scrolls. Its value is never rewritten while the owner types or dictates.
 * In « Idée », Return inserts a line and ⌘/Ctrl + Return saves; elsewhere Return never adds a line
 * and pasted line breaks become spaces.
 */
export function QuickAddField({
  fieldRef,
  chip,
  value,
  onValueChange,
  onReturn,
  trailing,
}: {
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  chip: QuickAddChip;
  value: string;
  onValueChange: (value: string) => void;
  onReturn: (action: QuickAddReturn) => void;
  /** The barcode button, on the chips that offer it. */
  trailing?: ReactNode;
}) {
  const idea = chip === "idea";

  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (field === null) return;
    field.style.height = "auto";
    const height = Math.min(field.scrollHeight, MAX_HEIGHT_PX);
    field.style.height = `${height}px`;
    field.style.overflowY = field.scrollHeight > MAX_HEIGHT_PX ? "auto" : "hidden";
  }, [fieldRef, value, chip]);

  // Switching to « Idée » while the field has focus ends the capture-open measure.
  useEffect(() => {
    if (idea && fieldRef.current !== null && document.activeElement === fieldRef.current) {
      markIdeaCaptureReady();
    }
  }, [idea, fieldRef]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const action = returnKeyAction({
      chip,
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      // Safari reports some composition Returns only through keyCode 229.
      isComposing: event.nativeEvent.isComposing || event.keyCode === 229,
    });
    if (action.type === "ignore" || action.type === "newline") return;
    event.preventDefault();
    if (action.type !== "block") onReturn(action);
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (idea) return;
    const pasted = event.clipboardData.getData("text/plain");
    if (!/[\r\n]/u.test(pasted)) return;
    event.preventDefault();
    const field = event.currentTarget;
    field.setRangeText(flattenPastedText(pasted), field.selectionStart, field.selectionEnd, "end");
    onValueChange(field.value);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start gap-1 rounded-control border border-controle bg-carte pl-3.5 focus-within:border-plume focus-within:outline focus-within:outline-1 focus-within:outline-plume">
        <textarea
          ref={fieldRef}
          rows={1}
          data-testid="quick-add-input"
          aria-label={t("quickAdd.placeholder")}
          aria-describedby={idea ? QUICK_ADD_IDEA_HINT_ID : undefined}
          placeholder={idea ? t("quickAdd.idea.placeholder") : t("quickAdd.placeholder")}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onFocus={() => {
            if (idea) markIdeaCaptureReady();
          }}
          autoComplete="off"
          autoCorrect={idea ? "on" : "off"}
          autoCapitalize={idea ? "sentences" : undefined}
          spellCheck={idea}
          enterKeyHint={idea ? "enter" : "done"}
          className="block min-h-12 min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-3 text-base leading-6 text-encre placeholder:text-sourdine focus-visible:outline-none"
        />
        {trailing ? <div className="flex h-12 shrink-0 items-center">{trailing}</div> : null}
      </div>
      {idea ? (
        <p
          id={QUICK_ADD_IDEA_HINT_ID}
          data-testid="quick-add-idea-hint"
          className="px-1 text-[0.8125rem] text-sourdine"
        >
          {t("quickAdd.idea.hint")}
        </p>
      ) : null}
    </div>
  );
}
