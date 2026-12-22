"use client";

import { Star } from "lucide-react";
import { useRef, type KeyboardEvent } from "react";
import { nextRating, starKeyValue, starStates } from "@/components/ui/stars-logic";
import { t, tPlural } from "@/i18n";

export type StarsProps = {
  value: number | null;
  /** Without onChange the stars are a read-only display. Tapping the current value clears it. */
  onChange?: (rating: number | null) => void;
  size?: "sm" | "md";
};

function StarIcon({ filled, size }: { filled: boolean; size: "sm" | "md" }) {
  return (
    <Star
      aria-hidden
      strokeWidth={1.75}
      className={`${size === "sm" ? "size-4" : "size-6"} ${
        filled ? "fill-aube-vif text-aube-vif" : "fill-transparent text-controle"
      }`}
    />
  );
}

/**
 * 1–5 rating: filled stars in aube-vif (3:1 on every surface), empty outlines in controle.
 * Interactive (R15): a radio group named « Ta note », one 44 px radio per star (« 4 étoiles
 * sur 5 »), arrows / Home / End move the choice; tapping the chosen star again clears it.
 */
export function Stars({ value, onChange, size = "md" }: StarsProps) {
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  const states = starStates(value);

  if (!onChange) {
    if (value === null) return null;
    return (
      <span
        role="img"
        aria-label={tPlural("rating.stars", value)}
        className="inline-flex items-center gap-0.5"
      >
        {states.map((s) => (
          <StarIcon key={s.value} filled={s.filled} size={size} />
        ))}
      </span>
    );
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = starKeyValue(value, event.key);
    if (next === null) return;
    event.preventDefault();
    radios.current[next - 1]?.focus();
    if (next !== value) onChange(next);
  };

  return (
    <div role="radiogroup" aria-label={t("field.rating")} className="flex" onKeyDown={onKeyDown}>
      {states.map((s) => (
        <button
          key={s.value}
          ref={(element) => {
            radios.current[s.value - 1] = element;
          }}
          type="button"
          role="radio"
          aria-checked={s.checked}
          aria-label={tPlural("rating.stars", s.value)}
          tabIndex={s.tabbable ? 0 : -1}
          onClick={() => onChange(nextRating(value, s.value))}
          // Large text: the five shrink together to stay on one line, never under 44 px.
          className="inline-flex size-11 min-w-[44px] items-center justify-center rounded-control transition-transform duration-150 hover:bg-aube-pale active:scale-95"
        >
          <StarIcon filled={s.filled} size={size} />
        </button>
      ))}
    </div>
  );
}
