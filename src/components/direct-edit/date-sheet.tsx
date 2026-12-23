"use client";

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";

import { FINISH_DATE_MIN } from "@/domain/item-finish";
import { FilterChip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { t } from "@/i18n";

import { createDayPick, dayChips, readDay, type DayChip } from "./date-sheet-logic";

export type DateSheetProps = {
  open: boolean;
  onClose(): void;
  /** The field's name: « Date ». */
  title: string;
  value: string | null;
  today: string;
  min?: string;
  /** Today unless said otherwise: most of what Muni notes has already happened. */
  max?: string;
  /** Said of a day after `max`, when the field has its own reason. */
  tooLate?: string;
  chips: readonly DayChip[];
  /** Called once at most for one opening, before `onClose`. */
  onPick(day: string): void;
  /** « Je ne sais plus », last, for a field that takes no day as an answer. */
  unknown?: { selected: boolean; onPick(): void };
  testId?: string;
};

const CHIP = "[data-day-chip]";
const onChip = (target: EventTarget | null) =>
  target instanceof Element && target.closest(CHIP) !== null;

/**
 * A day in two taps (028 FR-006): a chip saves and closes. « Autre jour… » shows the phone's own
 * picker, whose day is saved when it is left or when the sheet closes, never while it turns.
 */
export function DateSheet(props: DateSheetProps) {
  if (!props.open) return null;
  return <OpenDateSheet {...props} />;
}

function OpenDateSheet({
  onClose,
  title,
  value,
  today,
  min = FINISH_DATE_MIN,
  max = today,
  tooLate,
  chips,
  onPick,
  unknown,
  testId = "date-sheet",
}: DateSheetProps) {
  const range = { today, min, max };
  const latest = useRef({ range, onPick });
  latest.current = { range, onPick };
  const [pick] = useState(() =>
    createDayPick({
      value,
      range: () => latest.current.range,
      onPick: (day) => latest.current.onPick(day),
    }),
  );
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const [left, setLeft] = useState(false);
  const inputRef = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);

  // The page left with the sheet open (the phone's back gesture) is one more way of closing it.
  useEffect(() => () => void pick.finish(), [pick]);

  const close = () => {
    pick.finish();
    onClose();
  };
  const choose = (day: string) => {
    pick.choose(day);
    onClose();
  };
  const chooseUnknown = () => {
    pick.drop();
    if (unknown?.selected === false) unknown.onPick();
    onClose();
  };
  const leaveInput = () => {
    setLeft(true);
    if (pick.finish()) onClose();
  };

  const pickOther = () => {
    // Inside the tap: iOS opens its wheels only for a focus given there.
    flushSync(() => setTyping(true));
    const input = inputRef.current?.querySelector("input");
    input?.focus({ preventScroll: true });
    // On a computer the open calendar would keep the keys from the field.
    if (!window.matchMedia("(hover: none)").matches) return;
    try {
      input?.showPicker();
    } catch {
      // Not offered by this browser: a tap on the field opens it.
    }
  };

  const onBlur = (event: FocusEvent) => {
    // Another window took the focus: the field still is the active element.
    if (document.activeElement === event.target || onChip(event.relatedTarget)) return;
    if (!pressed.current) {
      leaveInput();
      return;
    }
    // The tap in progress says more: a chip gives its own day, the cross closes. The sheet must
    // not go before it lands, or it would touch what is behind.
    const landed = (click: MouseEvent) => {
      if (!onChip(click.target)) leaveInput();
    };
    window.addEventListener("click", landed, { once: true });
  };

  useEffect(() => {
    const down = () => {
      pressed.current = true;
    };
    const up = () => {
      // The click comes right after.
      setTimeout(() => {
        pressed.current = false;
      }, 0);
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);

  const offered = dayChips({ ...range, chips, value });
  const read = readDay(draft, range);
  // A year passes through 0002 and 0020 while it is typed: said once the field is left.
  const why =
    read.kind !== "refused" ? undefined : draft > max ? (tooLate ?? read.message) : read.message;
  const refused = left || draft > max ? why : undefined;
  return (
    <Sheet open onClose={close} title={title} testId={testId}>
      <div className="flex flex-col gap-3 pt-1 pb-2">
        <div role="group" aria-label={title} className="flex flex-wrap gap-2">
          {offered.map(({ chip, day, selected }) => (
            <FilterChip
              key={chip}
              selected={selected && !typing}
              onClick={() => choose(day)}
              data-day-chip=""
              data-testid={`${testId}-${chip}`}
            >
              {t(chip === "today" ? "edit.date.today" : "edit.date.yesterday")}
            </FilterChip>
          ))}
          <FilterChip
            selected={typing || (value !== null && offered.every(({ selected }) => !selected))}
            onClick={pickOther}
            data-day-chip=""
            data-testid={`${testId}-other`}
          >
            {t("edit.date.other")}
          </FilterChip>
          {unknown === undefined ? null : (
            <FilterChip
              selected={unknown.selected && !typing}
              onClick={chooseUnknown}
              data-day-chip=""
              data-testid={`${testId}-unknown`}
            >
              {t("finishDate.unknown")}
            </FilterChip>
          )}
        </div>
        {typing ? (
          <div ref={inputRef}>
            <TextField
              type="date"
              label={title}
              min={min}
              max={max}
              value={draft}
              error={refused}
              onChange={(event) => {
                pick.type(event.target.value);
                setDraft(event.target.value);
                setLeft(false);
              }}
              onBlur={onBlur}
              onKeyDown={(event: KeyboardEvent) => {
                if (event.key !== "Enter") return;
                // The button that takes the focus back must not receive the same key.
                event.preventDefault();
                leaveInput();
              }}
              data-testid={`${testId}-input`}
            />
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
