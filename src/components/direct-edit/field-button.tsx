"use client";

import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

/**
 * « Modifier le titre » (028 FR-030): the one tab stop of a field, beside its text, which stays a
 * plain text for a screen reader. Seen only when it has the keyboard's focus.
 */
export function FieldButton({
  name,
  value,
  onOpen,
}: {
  /** « le titre ». */
  name: string;
  /** What a chip or a number says, when the text beside it isn't enough: said, not shown. */
  value?: string;
  onOpen(): void;
}) {
  return (
    <button
      type="button"
      data-testid="edit-open"
      className={buttonClasses({
        variant: "secondary",
        size: "sm",
        className: "direct-edit-open",
      })}
      aria-label={value === undefined ? undefined : t("edit.openValue", { field: name, value })}
      onClick={onOpen}
    >
      {t("edit.open", { field: name })}
    </button>
  );
}
