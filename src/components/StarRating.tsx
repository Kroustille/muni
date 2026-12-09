"use client";

import { Stars } from "@/components/ui/Stars";

export type StarRatingProps = {
  value: number | null;
  onChange: (rating: number) => void;
};

/** Editable 1–5 rating; drawn by the shared <Stars> component (016). */
export function StarRating({ value, onChange }: StarRatingProps) {
  return <Stars value={value} onChange={onChange} />;
}
