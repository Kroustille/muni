"use client";

import { Stars } from "@/components/ui/Stars";

export type StarRatingProps = {
  value: number | null;
  onChange: (rating: number | null) => void;
};

/** Editable 1–5 rating (tap the current value to clear it); drawn by the shared <Stars> (016). */
export function StarRating({ value, onChange }: StarRatingProps) {
  return <Stars value={value} onChange={onChange} />;
}
