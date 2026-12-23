"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { itemLengthIssue, type Item, type ItemPatch } from "@/domain/item";
import {
  MusicArtistFields,
  type MusicArtistFieldValues,
  MusicTrackFields,
  type MusicTrackFieldValues,
  RecipeFields,
  recipeSourcePayloadFromValues,
  type RecipeFieldValues,
  withStoredCookbook,
  ShoppingFields,
  type ShoppingFieldValues,
} from "@/components/fields";
import { t } from "@/i18n";
import { FormSection } from "./form-section";
import {
  type FieldValues,
  patchFromValues,
  peoplePatchFromValues,
  recipeValuesToPatch,
  validateFieldValues,
  valuesFromItem,
} from "./item-detail-shared";
import {
  getCookbookUseCases,
  getItemUseCases,
  getPeoplePlacesUseCases,
} from "@/composition/client";

export type ItemDetailFormProps = {
  item: Item;
  /** Writes the patch of Enregistrer. */
  onSave: (patch: ItemPatch) => Promise<Item>;
  /** Enregistrer succeeded with the stored item. */
  onSaved?: (item: Item) => void;
  /** The form differs (or no longer differs) from what is stored. */
  onDirtyChange?: (dirty: boolean) => void;
  /** id of the <form>, so the sticky edit bar can submit it from outside. */
  formId?: string;
};

const serialize = (values: FieldValues): string => JSON.stringify(values);

/** Edit mode body (016 US6): every field of the item, grouped under section labels. */
export function ItemDetailForm({
  item,
  onSave,
  onSaved,
  onDirtyChange,
  formId,
}: ItemDetailFormProps) {
  const [values, setValues] = useState<FieldValues>(() => valuesFromItem(item));
  const baseline = useRef(serialize(values));
  const [titleError, setTitleError] = useState<string | undefined>();
  const [artistError, setArtistError] = useState<string | undefined>();
  const [precisionError, setPrecisionError] = useState<string | undefined>();
  /** A text over the 50 000-character cap: said here rather than failing on write or sync. */
  const [textError, setTextError] = useState<string | undefined>();
  const textErrorRef = useRef<HTMLParagraphElement>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    onDirtyChange?.(serialize(values) !== baseline.current);
  }, [values, onDirtyChange]);

  useEffect(() => {
    // The form may be scrolled far below its top, where the message shows.
    if (textError) textErrorRef.current?.scrollIntoView({ block: "center" });
  }, [textError]);

  useEffect(() => {
    if (item.type !== "recipe" || item.cookbookId === null) return;
    let cancelled = false;
    void getCookbookUseCases().then(async (useCases) => {
      const cookbook = await useCases.getCookbook(item.cookbookId!);
      if (cancelled || cookbook === undefined) return;
      const fill = (current: FieldValues): FieldValues =>
        withStoredCookbook(current as RecipeFieldValues, cookbook);
      // Filling in the stored cookbook is not an edit; what was typed meanwhile still is.
      baseline.current = serialize(fill(JSON.parse(baseline.current) as FieldValues));
      setValues(fill);
    });
    return () => {
      cancelled = true;
    };
  }, [item.type, item.cookbookId, item.id]);

  const save = useCallback(async () => {
    const errors = validateFieldValues(item, values);
    setTitleError(errors.titleError);
    setArtistError(errors.artistError);
    setPrecisionError(errors.precisionError);
    if (errors.titleError || errors.artistError || errors.precisionError) return;
    const recipeValues = item.type === "recipe" ? (values as RecipeFieldValues) : null;
    const patch: ItemPatch = recipeValues
      ? recipeValuesToPatch(recipeValues)
      : patchFromValues(item, values);
    const lengthIssue = itemLengthIssue(patch);
    if (lengthIssue === "title") setTitleError(t("validation.titleTooLong"));
    setTextError(lengthIssue === "text" ? t("validation.textTooLong") : undefined);
    if (lengthIssue !== null) return;
    setSaving(true);
    try {
      let updated: Item;
      if (recipeValues) {
        const useCases = await getItemUseCases();
        updated = await useCases.updateRecipe(
          item.id,
          patch,
          recipeSourcePayloadFromValues(recipeValues),
        );
      } else {
        // 017: « Conseillé par » typed text finds or creates its person.
        const { people } = await getPeoplePlacesUseCases();
        Object.assign(patch, await peoplePatchFromValues(item, values, people));
        updated = await onSave(patch);
      }
      baseline.current = serialize(values);
      onDirtyChange?.(false);
      onSaved?.(updated);
    } finally {
      setSaving(false);
    }
  }, [item, onSave, onSaved, onDirtyChange, values]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!saving) void save();
  };

  const clearTitle = () => setTitleError(undefined);

  return (
    <form id={formId} className="flex flex-col gap-4" onSubmit={onSubmit} aria-busy={saving}>
      {textError ? (
        <p
          ref={textErrorRef}
          role="alert"
          className="text-sm text-erreur"
          data-testid="item-text-too-long"
        >
          {textError}
        </p>
      ) : null}
      {item.type === "shopping" ? (
        <FormSection title={t("detail.section.essentials")}>
          <ShoppingFields
            values={values as ShoppingFieldValues}
            onChange={(next) => {
              setValues(next);
              clearTitle();
              setPrecisionError(undefined);
            }}
            titleError={titleError}
            precisionError={precisionError}
          />
        </FormSection>
      ) : null}
      {item.type === "recipe" ? (
        <FormSection title={t("detail.section.recipe")}>
          <RecipeFields
            values={values as RecipeFieldValues}
            onChange={(next) => {
              setValues(next);
              clearTitle();
            }}
            titleError={titleError}
            defaultSourceCollapsed={item.cookbookId === null}
          />
        </FormSection>
      ) : null}
      {item.type === "music_artist" ? (
        <FormSection title={t("detail.section.essentials")}>
          <MusicArtistFields
            values={values as MusicArtistFieldValues}
            onChange={(next) => {
              setValues(next);
              clearTitle();
            }}
            titleError={titleError}
          />
        </FormSection>
      ) : null}
      {item.type === "music_track" ? (
        <FormSection title={t("detail.section.essentials")}>
          <MusicTrackFields
            values={values as MusicTrackFieldValues}
            onChange={(next) => {
              setValues(next);
              clearTitle();
              setArtistError(undefined);
            }}
            titleError={titleError}
            artistError={artistError}
          />
        </FormSection>
      ) : null}
    </form>
  );
}
