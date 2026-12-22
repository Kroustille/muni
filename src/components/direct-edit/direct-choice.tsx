"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import type { FieldEdit } from "@/application/direct-edit/types";
import { FilterChip } from "@/components/ui/Chip";

import { useDirectEdit } from "./direct-edit-scope";
import { fieldLabel } from "./direct-text-logic";
import { FieldRead } from "./field-read";
import { useLeaving } from "./use-leaving";

export type DirectChoiceProps<T extends string> = {
  field: string;
  /** « l'humeur » */
  name: string;
  value: T | null;
  options: readonly { value: T; label: string }[];
  /** A tap on the current choice removes it. */
  clearable: boolean;
  /** How the value reads. */
  children: ReactNode;
  edit(value: T | null): FieldEdit;
  messages: { changed: string; removed?: string };
};

/** The page reads the new value back from the device; the choices don't wait for it longer. */
const READ_BACK_MS = 300;

/** What a tap on `tapped` saves; null when it only closes the choices. */
export function tappedChoice<T extends string>(
  value: T | null,
  tapped: T,
  clearable: boolean,
): { next: T | null } | null {
  if (tapped !== value) return { next: tapped };
  return clearable ? { next: null } : null;
}

/**
 * A choice among a few (028 FR-006): the chosen one, then all of them in the same place once
 * touched. A tap saves and closes. Nothing shows while it is empty and closed.
 */
export function DirectChoice<T extends string>(props: DirectChoiceProps<T>): ReactNode {
  const { field, name, value, options, children } = props;
  const { open, openField } = useDirectEdit();
  if (openField === field) return <Choices {...props} />;
  if (value === null) return null;
  return (
    <FieldRead
      field={field}
      pattern="choice"
      name={name}
      value={options.find((option) => option.value === value)?.label ?? value}
      onOpen={() => open(field)}
    >
      {children}
    </FieldRead>
  );
}

function Choices<T extends string>({
  field,
  name,
  value,
  options,
  clearable,
  edit,
  messages,
}: DirectChoiceProps<T>): ReactNode {
  const { owner, shut, save } = useDirectEdit();
  const rootRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<{ value: T | null; saved: boolean } | null>(null);

  const { leave } = useLeaving({
    active: true,
    fieldRef: { owner, field },
    root: rootRef,
    leave: async () => ({ kind: "unchanged" }),
    checkpoint: async () => undefined,
    stuck: () => false,
    onLeft: (_, by) => shut(field, { focus: by === "key" }),
  });

  // The control that opened them is gone: the focus comes here. A phone shows no ring on a chip.
  useLayoutEffect(() => {
    const group = rootRef.current;
    if (group === null) return;
    const chip = window.matchMedia("(hover: none)").matches
      ? null
      : (group.querySelector<HTMLElement>("[aria-pressed=true]") ??
        group.querySelector<HTMLElement>("[aria-pressed]"));
    (chip ?? group).focus({ preventScroll: true });
  }, []);

  // Closed once the page shows the new choice, so that the old one never flashes back.
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const readBack = picked !== null && picked.saved && picked.value === value;
  const saved = picked?.saved ?? false;
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => leaveRef.current("key"), readBack ? 0 : READ_BACK_MS);
    return () => clearTimeout(timer);
  }, [saved, readBack]);

  const choose = async (tapped: T) => {
    if (picked !== null) return;
    const change = tappedChoice(value, tapped, clearable);
    if (change === null) {
      leave("key");
      return;
    }
    const { next } = change;
    setPicked({ value: next, saved: false });
    const message = next === null ? (messages.removed ?? messages.changed) : messages.changed;
    const done = await save(edit(next), message);
    setPicked(done ? { value: next, saved: true } : null);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    // Échap closes the choices only: not the panel or the sheet around them.
    event.stopPropagation();
    leave("key");
  };

  const current = picked === null ? value : picked.value;
  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={fieldLabel(name)}
      tabIndex={-1}
      className="flex w-full flex-wrap gap-2 outline-none"
      data-field={field}
      data-pattern="choice"
      data-open=""
      onKeyDown={onKeyDown}
    >
      {options.map((option) => (
        <FilterChip
          key={option.value}
          selected={option.value === current}
          onClick={() => void choose(option.value)}
          data-testid="edit-option"
          data-value={option.value}
        >
          {option.label}
        </FilterChip>
      ))}
    </div>
  );
}
