"use client";

import { Check, Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import {
  clampSwipeOffset,
  isEdgeStart,
  swipeCommit,
  swipeIntent,
  type SwipeIntent,
} from "@/components/rows/swipe-gesture";
import { IconButton } from "@/components/ui/IconButton";
import { formatSetField, readSetFieldInput } from "@/domain/fitness/field-input";
import { roundLoad, TARGET_LIMITS } from "@/domain/fitness/exercise-target";
import type { SetField, SetRowLayout } from "@/domain/fitness/set-input-layout";
import type { SetPlaceholder } from "@/domain/fitness/set-placeholders";
import type { SetRow as StoredSet } from "@/domain/fitness/workout-log";
import { t, type MessageKey } from "@/i18n";
import { formatKg, formatNumberFr } from "./fitness-format";

const INPUT_MODE: Record<SetField, "numeric" | "decimal" | "text"> = {
  reps: "numeric",
  rpe: "numeric",
  charge: "decimal",
  duration: "decimal",
  seconds: "numeric",
  distanceNote: "text",
};

const TEST_ID: Record<SetField, string> = {
  reps: "fitness-set-reps",
  charge: "fitness-set-charge",
  duration: "fitness-set-duration",
  seconds: "fitness-set-duration",
  rpe: "fitness-set-rpe",
  distanceNote: "fitness-set-distance",
};

const HINT: Record<SetField, MessageKey> = {
  reps: "fitness.workout.hint.reps",
  charge: "fitness.workout.hint.charge",
  duration: "fitness.workout.hint.duration",
  seconds: "fitness.target.error.duration",
  rpe: "fitness.workout.hint.rpe",
  distanceNote: "fitness.workout.hint.distanceNote",
};

/** The accessible name of a field (« Charge, série 2 »). */
function fieldLabel(field: SetField, layout: SetRowLayout, n: string): string {
  const key: MessageKey =
    field === "charge"
      ? layout.chargeRole === "added"
        ? "fitness.workout.addedLabel"
        : layout.chargeRole === "assistance"
          ? "fitness.workout.assistanceLabel"
          : "fitness.workout.chargeLabel"
      : field === "reps"
        ? "fitness.workout.repsLabel"
        : field === "rpe"
          ? "fitness.workout.rpeLabel"
          : field === "distanceNote"
            ? "fitness.workout.distanceLabel"
            : "fitness.workout.durationLabel";
  return t(key, { n });
}

/** A folded field's short title (« RPE », « Lest »). */
export function columnTitle(field: SetField, layout: SetRowLayout): string {
  switch (field) {
    case "charge":
      return layout.chargeRole === "added"
        ? t("fitness.workout.col.added")
        : layout.chargeRole === "assistance"
          ? t("fitness.workout.col.assistance")
          : t("fitness.workout.col.kg");
    case "reps":
      return t("fitness.workout.col.reps");
    case "seconds":
      return t("fitness.workout.col.duration");
    case "duration":
      return t("fitness.workout.col.durationMinutes");
    case "distanceNote":
      return t("fitness.workout.col.distance");
    default:
      return t("fitness.workout.rpe");
  }
}

function placeholderText(field: SetField, placeholder: SetPlaceholder): string | undefined {
  switch (field) {
    case "charge":
      return placeholder.chargeKg === undefined ? undefined : formatNumberFr(placeholder.chargeKg);
    case "reps":
      return placeholder.reps === undefined ? undefined : String(placeholder.reps);
    case "seconds":
      return placeholder.durationSeconds === undefined
        ? undefined
        : String(placeholder.durationSeconds);
    case "duration":
      return placeholder.durationSeconds === undefined
        ? undefined
        : formatNumberFr(placeholder.durationSeconds / 60);
    default:
      return undefined;
  }
}

/**
 * The set grid: # · Précédent · fields · ✓ (shared with the column header row). It fits a card at
 * 320 px. Narrower than 16 rem, on a phone with large text, the row wraps and each value has its
 * own title (`NARROW_TITLE`), so that nothing is cut (028).
 */
export function setGridColumns(fieldCount: number, numbered: boolean): string {
  return [
    numbered ? "2.25rem" : "",
    "minmax(2.5rem,1fr)",
    ...Array.from({ length: fieldCount }, () => "minmax(3.25rem,4.75rem)"),
    "2.75rem",
  ]
    .filter(Boolean)
    .join(" ");
}

const NARROW_TITLE = "hidden shrink-0 text-xs font-semibold text-sourdine @max-[16rem]:inline";

type Gesture = { pointerId: number; x: number; y: number; startedAt: number; intent: SwipeIntent };

export type SetRowViewProps = {
  set: StoredSet;
  /** « 2 » for the second work set. */
  number: number;
  layout: SetRowLayout;
  /** Folded fields shown under the row (« Plus »). */
  expanded: boolean;
  placeholder: SetPlaceholder;
  previous: string;
  stepKg: number;
  editable: boolean;
  onChange: (next: StoredSet, field: SetField) => void;
  /** A field was left, or − / + used: write now rather than after the pause. */
  onCommit: () => void;
  onToggleDone: () => void;
  onMenu: () => void;
  onSwipeDelete: () => void;
};

/**
 * One set (019 FR-021 to FR-025): the number opens the set's actions; placeholders show the
 * target and last time in grey; a value a field refuses stays on screen with its hint and is
 * never saved; swipe left deletes it.
 */
/** How long − / + stay after the charge field loses focus. */
const STEPPER_HIDE_MS = 250;

export function SetRowView({
  set,
  number,
  layout,
  expanded,
  placeholder,
  previous,
  stepKg,
  editable,
  onChange,
  onCommit,
  onToggleDone,
  onMenu,
  onSwipeDelete,
}: SetRowViewProps) {
  const baseId = useId();
  const rowRef = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState<Partial<Record<SetField, string>>>({});
  const [stepping, setStepping] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const hideStepper = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(hideStepper.current);
    },
    [],
  );

  const done = set.done === true;
  const label = set.warmup === true ? t("fitness.workout.warmupMark") : String(number);
  const n = set.warmup === true ? t("fitness.workout.warmup") : String(number);
  const refused = (field: SetField) =>
    typed[field] !== undefined && !readSetFieldInput({}, field, typed[field]!).ok;

  const type = (field: SetField, raw: string) => {
    setTyped((current) => ({ ...current, [field]: raw }));
    const read = readSetFieldInput(set, field, raw);
    if (read.ok) onChange(read.set, field);
  };

  const leave = (field: SetField) => {
    if (!refused(field)) {
      setTyped((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
    onCommit();
  };

  const step = (direction: -1 | 1) => {
    const current = set.chargeKg ?? placeholder.chargeKg ?? 0;
    const value = Math.min(
      TARGET_LIMITS.loadMaxKg,
      Math.max(0, roundLoad(current + direction * stepKg)),
    );
    setTyped((currentTyped) => {
      const next = { ...currentTyped };
      delete next.charge;
      return next;
    });
    onChange({ ...set, chargeKg: value }, "charge");
    onCommit();
  };

  const available = { right: false, left: editable };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!editable || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("input,button")) return;
    if (event.pointerType !== "mouse" && isEdgeStart(event.clientX, window.innerWidth)) return;
    gesture.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startedAt: event.timeStamp,
      intent: "pending",
    };
    suppressClick.current = false;
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current === null || event.pointerId !== current.pointerId) return;
    const dx = event.clientX - current.x;
    if (current.intent === "pending") {
      current.intent = swipeIntent(dx, event.clientY - current.y);
      if (current.intent === "horizontal") {
        try {
          rowRef.current?.setPointerCapture(event.pointerId);
        } catch {
          // A synthetic pointer cannot be captured; the drag still works.
        }
        setDragging(true);
      }
    }
    if (current.intent === "horizontal") setOffset(clampSwipeOffset(dx, available));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    gesture.current = null;
    setDragging(false);
    if (current === null || current.intent !== "horizontal") return;
    suppressClick.current = true;
    const width = rowRef.current?.offsetWidth ?? 0;
    const direction = swipeCommit({
      dx: event.clientX - current.x,
      width,
      durationMs: event.timeStamp - current.startedAt,
      available,
    });
    if (direction !== "left") {
      setOffset(0);
      return;
    }
    setOffset(-width);
    timer.current = setTimeout(() => {
      onSwipeDelete();
      setOffset(0);
    }, 160);
  };

  const input = (field: SetField, className = "") => {
    const isRefused = refused(field);
    const shown = typed[field] ?? formatSetField(set, field);
    return (
      <input
        key={field}
        type="text"
        inputMode={INPUT_MODE[field]}
        pattern={INPUT_MODE[field] === "numeric" ? "[0-9]*" : undefined}
        enterKeyHint="next"
        autoComplete="off"
        maxLength={field === "distanceNote" ? 500 : undefined}
        readOnly={!editable}
        aria-label={fieldLabel(field, layout, n)}
        aria-invalid={isRefused || undefined}
        aria-describedby={isRefused ? `${baseId}-${field}-hint` : undefined}
        placeholder={placeholderText(field, placeholder)}
        value={shown}
        data-testid={TEST_ID[field]}
        onChange={(event) => type(field, event.target.value)}
        onFocus={() => {
          if (field !== "charge" || !editable) return;
          clearTimeout(hideStepper.current);
          setStepping(true);
        }}
        onBlur={(event) => {
          // Hidden a moment later: collapsing at once would move « + Série » or the next row
          // under the finger between the press and the release, and the tap would be lost.
          if (!rowRef.current?.contains(event.relatedTarget as Node | null)) {
            clearTimeout(hideStepper.current);
            hideStepper.current = setTimeout(() => setStepping(false), STEPPER_HIDE_MS);
          }
          leave(field);
        }}
        className={`min-h-11 w-full min-w-0 rounded-control border px-1 text-center text-base font-semibold text-encre tabular-nums placeholder:font-medium placeholder:text-sourdine read-only:border-transparent read-only:bg-transparent ${
          isRefused ? "border-erreur" : "border-trait bg-carte"
        } ${className}`}
      />
    );
  };

  const shownFields = layout.fields;
  const foldedFields = expanded ? layout.folded : [];
  const hints = [...shownFields, ...foldedFields].filter(refused);

  return (
    <div className="relative overflow-hidden rounded-control" data-testid="fitness-set-row">
      {offset < 0 ? (
        <div
          aria-hidden
          className="absolute inset-0 flex items-center justify-end bg-sourdine px-4 text-sm font-semibold text-carte"
        >
          {t("fitness.workout.removeSet")}
        </div>
      ) : null}
      <div
        ref={rowRef}
        className={`relative touch-pan-y rounded-control px-1 py-1 ${done ? "bg-plume-pale" : "bg-carte"} ${
          dragging ? "" : "transition-transform duration-150 ease-aube"
        }`}
        style={offset !== 0 ? { transform: `translateX(${offset}px)` } : undefined}
        data-done={done || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          gesture.current = null;
          setDragging(false);
          setOffset(0);
        }}
        onClickCapture={(event) => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <div
          className="grid items-center gap-1.5 @max-[16rem]:flex @max-[16rem]:flex-wrap"
          style={{ gridTemplateColumns: setGridColumns(shownFields.length, layout.numbered) }}
        >
          {layout.numbered ? (
            editable ? (
              <button
                type="button"
                aria-label={t("fitness.workout.setMenu", { n })}
                className="-mx-1 flex min-h-11 min-w-9 items-center justify-center rounded-control text-sm font-bold text-sourdine hover:bg-brume"
                data-testid="fitness-set-menu"
                onClick={onMenu}
              >
                {label}
              </button>
            ) : (
              <span className="min-w-9 text-center text-sm font-bold text-sourdine">{label}</span>
            )
          ) : null}
          <div className="contents @max-[16rem]:order-1 @max-[16rem]:flex @max-[16rem]:basis-full @max-[16rem]:flex-wrap @max-[16rem]:gap-x-2 @max-[16rem]:px-1">
            <span aria-hidden className={NARROW_TITLE}>
              {t("fitness.workout.col.previous")}
            </span>
            <span
              className="truncate text-center text-sm text-sourdine tabular-nums @max-[18rem]:whitespace-normal"
              data-testid="fitness-set-previous"
            >
              {previous}
            </span>
          </div>
          {shownFields.map((field) => (
            <div
              key={field}
              className="contents @max-[16rem]:order-1 @max-[16rem]:flex @max-[16rem]:basis-full @max-[16rem]:flex-wrap @max-[16rem]:items-center @max-[16rem]:gap-x-2 @max-[16rem]:px-1"
            >
              <span aria-hidden className={NARROW_TITLE}>
                {columnTitle(field, layout)}
              </span>
              {input(field, "@max-[16rem]:w-16 @max-[16rem]:flex-auto")}
            </div>
          ))}
          <button
            type="button"
            aria-pressed={done}
            aria-label={t("fitness.workout.doneLabel", { n })}
            disabled={!editable}
            data-testid="fitness-set-done"
            onClick={() => {
              setTyped({});
              onToggleDone();
            }}
            className={`flex size-11 items-center justify-center rounded-control border transition-colors @max-[16rem]:ml-auto duration-150 disabled:opacity-100 ${
              done ? "border-plume bg-plume text-carte" : "border-trait bg-carte text-sourdine"
            }`}
          >
            <Check className="size-5" strokeWidth={2.25} aria-hidden />
          </button>
        </div>
        {stepping && shownFields.includes("charge") ? (
          <div className="mt-1 flex flex-wrap items-center justify-end gap-1">
            <IconButton
              label={t("fitness.workout.chargeDown", { step: formatKg(stepKg) })}
              icon={<Minus className="size-5" strokeWidth={2} />}
              variant="secondary"
              data-testid="fitness-set-charge-down"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => step(-1)}
            />
            <span className="px-1 text-sm text-sourdine">{formatKg(stepKg)}</span>
            <IconButton
              label={t("fitness.workout.chargeUp", { step: formatKg(stepKg) })}
              icon={<Plus className="size-5" strokeWidth={2} />}
              variant="secondary"
              data-testid="fitness-set-charge-up"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => step(1)}
            />
          </div>
        ) : null}
        {foldedFields.length > 0 ? (
          <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
            {foldedFields.map((field) => (
              <label
                key={field}
                className="flex max-w-full flex-wrap items-center gap-1.5 text-sm text-sourdine"
              >
                {columnTitle(field, layout)}
                <span className={`max-w-full ${field === "distanceNote" ? "w-40" : "w-20"}`}>
                  {input(field)}
                </span>
              </label>
            ))}
          </div>
        ) : null}
        {hints.map((field) => (
          <p
            key={field}
            id={`${baseId}-${field}-hint`}
            className="mt-1 px-1 text-sm font-medium text-erreur"
            data-testid="fitness-set-hint"
          >
            {t(HINT[field])} {t("fitness.workout.hint.notSaved")}
          </p>
        ))}
      </div>
    </div>
  );
}
