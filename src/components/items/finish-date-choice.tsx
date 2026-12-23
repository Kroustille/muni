"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { FINISH_DATE_MIN, type FinishDateChoice, type FinishableType } from "@/domain/item-finish";
import { LANDING_MS } from "@/components/direct-edit/direct-text-logic";
import { FilterChip } from "@/components/ui/Chip";
import { TextField } from "@/components/ui/TextField";
import { t } from "@/i18n";
import {
  createFinishDayTyping,
  selectedFinishChip,
  typedFinishDay,
  type FinishChip,
  type SaveOn,
} from "./finish-date-choice-logic";

/** Slightly tighter chips so the three answers share one line on a 390 px phone. */
const COMPACT_CHIP = "px-2.5! text-[0.8125rem]!";

const CHIPS: readonly { chip: FinishChip; label: () => string }[] = [
  { chip: "today", label: () => t("finishDate.today") },
  { chip: "other", label: () => t("finishDate.other") },
  { chip: "unknown", label: () => t("finishDate.unknown") },
];

/**
 * « Terminé quand ? » / « Vu quand ? » (002/003): Aujourd'hui (the default, already applied),
 * Une autre date (native date input, up to today) or Je ne sais plus. Every answer is one write.
 *
 * `saveOn="leave"` (028): a typed day is saved when its field is left, never while the wheels of an
 * iPhone turn, and the stored answer shows again as soon as it changes (« Annuler »).
 */
export function FinishDateChoice({
  type,
  value,
  todayKey,
  onChange,
  saveOn = "change",
}: {
  type: FinishableType;
  /** The stored answer; null for an item finished before the question existed. */
  value: FinishDateChoice | null;
  todayKey: string;
  onChange: (choice: FinishDateChoice) => void;
  saveOn?: SaveOn;
}) {
  const labelId = useId();
  const [pickingOther, setPickingOther] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const selected = selectedFinishChip(value, pickingOther);
  const storedDay = value?.kind === "date" ? value.date : "";
  const day = draft ?? storedDay;
  const future = typedFinishDay(day, todayKey).kind === "future";

  const latest = useRef({ todayKey, storedDay, onChange });
  latest.current = { todayKey, storedDay, onChange };
  const [typing] = useState(() =>
    createFinishDayTyping({
      saveOn,
      todayKey: () => latest.current.todayKey,
      storedDay: () => latest.current.storedDay,
      save: (date) => latest.current.onChange({ kind: "date", date }),
    }),
  );
  // The page left with the day still open is one more way out.
  useEffect(() => () => void typing.leave(), [typing]);

  const stored = value === null ? "" : `${value.kind} ${storedDay}`;
  useEffect(() => {
    if (saveOn !== "leave" || typing.pending) return;
    setDraft(null);
    setPickingOther(false);
  }, [saveOn, typing, stored]);

  function pick(chip: FinishChip) {
    if (chip === "other") {
      leaveDay();
      setPickingOther(true);
      return;
    }
    typing.forget();
    setPickingOther(false);
    setDraft(null);
    setRefused(false);
    if (chip !== selected) onChange({ kind: chip });
  }

  /** Keeps « Une autre date » open while typing: the saved answer arrives a render later. */
  function typeDay(input: string) {
    setDraft(input);
    setRefused(false);
    typing.type(input);
  }

  function leaveDay() {
    const left = typing.leave();
    setRefused(left === "refused");
    if (left === "emptied") setDraft(null);
  }

  const chipsRef = useRef<HTMLDivElement>(null);
  const leftForChip = useRef(false);
  const pressedChip = usePressInside(chipsRef, saveOn === "leave", () => {
    if (leftForChip.current) leaveDay();
    leftForChip.current = false;
  });

  function onBlur(event: FocusEvent) {
    // Another window took the focus: the field still is the active element.
    if (document.activeElement === event.target) return;
    // The tap in progress on a chip gives its own answer.
    if (pressedChip.current) leftForChip.current = true;
    else leaveDay();
  }

  return (
    <div className="flex flex-col gap-2" data-testid="finish-date">
      <p id={labelId} className="text-sm font-semibold text-sourdine">
        {t(type === "book" ? "finishDate.question.book" : "finishDate.question.movie")}
      </p>
      <div ref={chipsRef} role="group" aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
        {CHIPS.map(({ chip, label }) => (
          <FilterChip
            key={chip}
            selected={selected === chip}
            className={COMPACT_CHIP}
            data-testid={`finish-date-${chip}`}
            onClick={() => pick(chip)}
          >
            {label()}
          </FilterChip>
        ))}
      </div>
      {selected === "other" ? (
        <TextField
          type="date"
          label={t(type === "book" ? "finishDate.day" : "movies.watchedAt")}
          data-testid="finish-date-day"
          min={FINISH_DATE_MIN}
          max={todayKey}
          value={day}
          error={
            future ? t("finishDate.future") : refused ? t("memories.error.invalidDate") : undefined
          }
          onChange={(event) => typeDay(event.target.value)}
          onBlur={onBlur}
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key === "Enter" || event.key === "Escape") leaveDay();
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Whether a press started inside `box`, from the finger down to the click it makes, or to
 * `LANDING_MS` after the finger is up without one. `ended` runs after the click's own handlers.
 */
function usePressInside(
  box: RefObject<HTMLElement | null>,
  active: boolean,
  ended: () => void,
): RefObject<boolean> {
  const pressed = useRef(false);
  const latest = useRef(ended);
  latest.current = ended;
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const end = () => {
      clearTimeout(timer);
      if (!pressed.current) return;
      pressed.current = false;
      latest.current();
    };
    const down = (event: PointerEvent) => {
      clearTimeout(timer);
      pressed.current =
        event.target instanceof Node && box.current?.contains(event.target) === true;
    };
    const up = () => {
      timer = setTimeout(end, LANDING_MS);
    };
    const click = () => setTimeout(end, 0);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("click", click, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("click", click, true);
    };
  }, [active, box]);
  return pressed;
}
