"use client";

import type { PersonFieldValue } from "@/application/people-places/person-field-value";
import { recommendedByLabel } from "@/components/fields/labels";
import { PersonField } from "@/components/people-places/person-field";

export type RecommenderFieldProps = {
  value: PersonFieldValue;
  onChange: (value: PersonFieldValue) => void;
  /** A person was picked or created (quick add saves it at once, 018). */
  onPick?: (value: PersonFieldValue) => void;
  autoFocus?: boolean;
  testId?: string;
};

/**
 * « Conseillé par » on every type (018 FR-010, 017 FR-006): a person, picked or created in the
 * people combobox; typed text is resolved on save. The one recommender field of the app.
 */
export function RecommenderField({
  value,
  onChange,
  onPick,
  autoFocus,
  testId = "recommended-by",
}: RecommenderFieldProps) {
  return (
    <PersonField
      label={recommendedByLabel()}
      value={value}
      onChange={onChange}
      onPick={onPick}
      autoFocus={autoFocus}
      testId={testId}
    />
  );
}
