"use client";

import { RecommendedByInput, type RecommendedByInputProps } from "@/components/RecommendedByInput";

export type RecommenderFieldProps = RecommendedByInputProps;

/**
 * « Conseillé par » on every type (018 FR-010): free text with the names already used as
 * suggestions. The one recommender field of the app, so 017 swaps it for its person field.
 */
export function RecommenderField(props: RecommenderFieldProps) {
  return <RecommendedByInput {...props} />;
}
