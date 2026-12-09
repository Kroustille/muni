"use client";

import { Star } from "lucide-react";
import { starStates } from "@/components/ui/stars-logic";
import { t } from "@/i18n";

export type StarsProps = {
  value: number | null;
  /** Without onChange the stars are a read-only display. */
  onChange?: (rating: number) => void;
  size?: "sm" | "md";
};

function StarIcon({ filled, size }: { filled: boolean; size: "sm" | "md" }) {
  return (
    <Star
      aria-hidden
      strokeWidth={1.75}
      className={`${size === "sm" ? "size-4" : "size-6"} ${
        filled ? "fill-aube text-aube" : "fill-transparent text-sourdine/60"
      }`}
    />
  );
}

/**
 * 1–5 rating in aube stars. Interactive: role="group" named "Note", one 44px button per star
 * named "1"…"5" with aria-pressed on the chosen one.
 */
export function Stars({ value, onChange, size = "md" }: StarsProps) {
  const states = starStates(value);

  if (!onChange) {
    if (value === null) return null;
    return (
      <span
        role="img"
        aria-label={`${t("field.rating")} ${t("rating.outOfFive").replace("{rating}", String(value))}`}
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
          onClick={() => onChange(s.value)}
          className="inline-flex size-11 items-center justify-center rounded-control transition-transform duration-150 hover:bg-aube-pale active:scale-95"
        >
          <StarIcon filled={s.filled} size={size} />
          <span className="sr-only">{s.value}</span>
        </button>
      ))}
    </div>
  );
}
