"use client";

import { useEffect, useRef, useState } from "react";

import type { PersonFieldValue } from "@/application/people-places/person-field-value";
import type { AddedItem } from "@/application/quick-add/quick-add-actions";
import { recommenderLabel } from "@/components/fields/labels";
import { RecommenderField } from "@/components/fields/recommender-field";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { FilterChip } from "@/components/ui/Chip";
import { t } from "@/i18n";

export type BookAddedExtrasProps = {
  entry: AddedItem;
  onNotOwned: (notOwned: boolean) => void;
  onRecommendedBy: (value: PersonFieldValue) => void;
};

/**
 * Under a book just added (018 US1): « Pas encore chez moi » in one tap and « Conseillé par… »,
 * both optional second taps; the status choice above and « Compléter » below stay as they are.
 */
export function BookAddedExtras({ entry, onNotOwned, onRecommendedBy }: BookAddedExtrasProps) {
  const [editing, setEditing] = useState(false);
  const stored = (): PersonFieldValue => ({
    personId: entry.recommendedByPersonId,
    name: entry.recommendedBy ?? "",
  });
  const [draft, setDraft] = useState<PersonFieldValue>(stored);
  const openRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  // Back on « Conseillé par… » once the field closes, so focus never falls to the page.
  useEffect(() => {
    if (wasEditing.current && !editing) openRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const save = (value: PersonFieldValue) => {
    setEditing(false);
    const unchanged =
      value.personId === entry.recommendedByPersonId &&
      (value.personId !== null || value.name.trim() === (entry.recommendedBy ?? ""));
    if (!unchanged) onRecommendedBy(value);
  };

  return (
    <div className="flex flex-col gap-2" data-testid="quick-add-book-extras">
      <div className="flex flex-wrap items-center gap-2">
        <FilterChip
          selected={entry.notOwned}
          data-testid="quick-add-not-owned"
          onClick={() => onNotOwned(!entry.notOwned)}
        >
          {t("books.wishlist.notOwned")}
        </FilterChip>
        {editing ? null : (
          <button
            ref={openRef}
            type="button"
            data-variant="quiet"
            className={buttonClasses({ variant: "quiet", size: "sm" })}
            data-testid="quick-add-recommended-by-open"
            onClick={() => {
              setDraft(stored());
              setEditing(true);
            }}
          >
            {entry.recommendedBy
              ? recommenderLabel(entry.recommendedBy)
              : t("books.wishlist.recommendedByOpen")}
          </button>
        )}
      </div>
      {editing ? (
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            save(draft);
          }}
        >
          <div className="min-w-0 flex-1">
            <RecommenderField
              value={draft}
              onChange={setDraft}
              onPick={save}
              autoFocus
              testId="quick-add-recommended-by"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm">
            {t("books.wishlist.recommendedBySave")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
