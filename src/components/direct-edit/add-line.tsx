"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { filterChipClasses } from "@/components/ui/chip-styles";
import { t } from "@/i18n";

import { useDirectEdit } from "./direct-edit-scope";

export type AddField = {
  field: string;
  /** On the button: « Humeur ». */
  label: string;
  /** After « Ajouter : », without its article: « humeur ». */
  name: string;
  /** Called inside the tap: the keyboard opens with it. */
  onOpen(): void;
};

const FIRST = 4;

/**
 * What the page has no value for yet, on one line (028 FR-011): the first four, then « Autres… »
 * unfolds the rest. `fields` holds the empty ones only; the field being added leaves the line.
 */
export function AddLine({
  fields,
  first = FIRST,
}: {
  fields: readonly AddField[];
  first?: number;
}) {
  const { openField } = useDirectEdit();
  const [unfolded, setUnfolded] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Counted with the open one, so that no other button slides into its place meanwhile.
  const offered = unfolded ? fields : fields.slice(0, first);
  const shown = offered.filter(({ field }) => field !== openField);
  const more = !unfolded && fields.length > first;
  if (shown.length === 0 && !more) return null;

  const unfold = () => {
    flushSync(() => setUnfolded(true));
    rootRef.current
      ?.querySelector<HTMLElement>(`[data-add="${CSS.escape(fields[first]!.field)}"]`)
      ?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={t("action.add")}
      className="flex flex-wrap gap-2"
      data-testid="edit-add-line"
    >
      {shown.map(({ field, label, name, onOpen }) => (
        <button
          key={field}
          type="button"
          aria-label={t("edit.add", { field: name })}
          className={filterChipClasses(false, "pl-2.5!")}
          onClick={onOpen}
          data-testid="edit-add"
          data-add={field}
        >
          <Plus className="size-4 text-plume" strokeWidth={2} aria-hidden />
          {label}
        </button>
      ))}
      {more ? (
        <button
          type="button"
          aria-expanded={false}
          className={filterChipClasses(false, "text-sourdine!")}
          onClick={unfold}
          data-testid="edit-add-more"
        >
          {t("edit.more")}
        </button>
      ) : null}
    </div>
  );
}
