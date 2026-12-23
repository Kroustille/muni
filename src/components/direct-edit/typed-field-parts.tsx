"use client";

import {
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/Button";
import { t } from "@/i18n";

import { movedAway, opensOnClick } from "./direct-text-logic";
import { wordsSelected } from "./read-words";
import type { TypedField } from "./use-typed-field";

export type Point = { x: number; y: number };

/** Opens on a tap, where it fell; scrolling, selecting and links stay as they are. */
export function useGround(onOpen: (at: Point, target: EventTarget) => void) {
  const [pressed, setPressed] = useState(false);
  const press = useRef<(Point & { selected: boolean }) | null>(null);
  const release = () => setPressed(false);
  return {
    "data-pressed": pressed ? "" : undefined,
    onPointerDown(event: PointerEvent) {
      press.current = { x: event.clientX, y: event.clientY, selected: wordsSelected() };
      setPressed(true);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: release,
    onClick(event: MouseEvent) {
      const start = press.current;
      press.current = null;
      const at = { x: event.clientX, y: event.clientY };
      const opens = opensOnClick({
        selected: wordsSelected(),
        selectedAtStart: start?.selected ?? false,
        moved: start !== null && movedAway(start, at),
        onLink: event.target instanceof Element && event.target.closest("a") !== null,
      });
      if (opens) onOpen(at, event.target);
    },
  };
}

/** What is read, and opens its field when touched; scrolling, selecting and links stay as they are. */
export function ReadGround({
  onOpen,
  className = "",
  children,
}: {
  /** Where it was touched, for a field that puts the cursor there. */
  onOpen(at: Point, target: EventTarget): void;
  className?: string;
  children: ReactNode;
}) {
  const ground = useGround(onOpen);
  return (
    <div
      className={`direct-edit-ground flex min-h-11 flex-wrap items-center ${className}`}
      data-testid="edit-read"
      {...ground}
    >
      {children}
    </div>
  );
}

/** Under the field: what is wrong, with « Rétablir » or « Restaurer ». */
export function FieldMessage({ id, typed }: { id: string; typed: TypedField }) {
  const { notice } = typed;
  if (notice === null) return null;
  const { kind, text } = notice;
  return (
    <div className="flex flex-wrap items-center gap-x-2 pt-1 text-sm">
      <p
        id={id}
        role={kind === "given_back" ? "status" : "alert"}
        data-testid={kind === "gone" ? "edit-gone" : "edit-message"}
        className={kind === "given_back" ? "text-sourdine" : "font-medium text-erreur"}
      >
        {text}
      </p>
      {kind === "gone" ? (
        <Button
          variant="quiet"
          size="sm"
          data-testid="edit-gone-restore"
          onClick={() => void typed.restore()}
        >
          {t("edit.gone.restore")}
        </Button>
      ) : null}
      {kind === "refused" || kind === "failed" ? (
        <Button variant="quiet" size="sm" data-testid="edit-revert" onClick={typed.revert}>
          {t("edit.revert")}
        </Button>
      ) : null}
    </div>
  );
}

/** What every input of a field has in common. */
export function inputProps(typed: TypedField, messageId: string) {
  const { notice } = typed;
  return {
    "data-testid": "edit-input",
    autoComplete: "off",
    "aria-invalid": notice !== null && notice.kind !== "given_back" ? true : undefined,
    "aria-describedby": notice !== null ? messageId : undefined,
  } as const;
}

/** Given by the opening, the focus puts the cursor after the words. */
export function caretAtEnd(event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) {
  const input = event.currentTarget;
  input.setSelectionRange(input.value.length, input.value.length);
}
