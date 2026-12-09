"use client";

import { Star } from "lucide-react";
import { nextRating, starStates } from "@/components/ui/stars-logic";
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
 * Interactive: role="group" named "Note", one 44 px button per star named "1"…"5" with
 * aria-pressed on the chosen one; tapping the chosen star again clears the rating.
 */
export function Stars({ value, onChange, size = "md" }: StarsProps) {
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

  return (
    <div role="group" aria-label={t("field.rating")} className="flex">
      {states.map((s) => (
        <button
          key={s.value}
          type="button"
          aria-pressed={s.pressed}
          onClick={() => onChange(nextRating(value, s.value))}
          className="inline-flex size-11 items-center justify-center rounded-control transition-transform duration-150 hover:bg-aube-pale active:scale-95"
        >
          <StarIcon filled={s.filled} size={size} />
          <span className="sr-only">{s.value}</span>
        </button>
      ))}
    </div>
  );
}
