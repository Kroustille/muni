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
  ShoppingFields,
  type ShoppingFieldValues,
} from "@/components/fields";
import {
  BookDetailSections,
  emptyBookDiscoveryFieldValues,
  itemToBookDiscoveryValues,
} from "@/components/items/BookDetailSections";
import { MovieDetailSections } from "@/components/items/MovieDetailSections";
import {
  type MovieDiscoveryFieldValues,
  emptyMovieDiscoveryFieldValues,
  itemToMovieDiscoveryValues,
  movieDiscoveryValuesToPatch,
} from "@/components/movies/movie-discovery-fields";
import { bookDiscoveryValuesToPatch } from "@/components/books/book-discovery-fields";
import type { BookDiscoveryFieldValues } from "@/components/books/book-discovery-fields";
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
import { localCalendarDate } from "@/domain/music-practice-dates";

export type ItemDetailFormProps = {
  item: Item;
  /** Writes a patch; used by Enregistrer and by immediate sub-actions (loan return). */
  onSave: (patch: ItemPatch) => Promise<Item>;
  /** Enregistrer succeeded with the stored item. */
  onSaved?: (item: Item) => void;
  /** The form differs (or no longer differs) from what is stored. */
  onDirtyChange?: (dirty: boolean) => void;
  /** id of the <form>, so the sticky edit bar can submit it from outside. */
  formId?: string;
  onLibraryChange?: () => void;
  tagSuggestions?: readonly string[];
};

type Draft = {
  values: FieldValues;
  bookDiscovery: BookDiscoveryFieldValues;
  movieDiscovery: MovieDiscoveryFieldValues;
};

function draftFromItem(item: Item): Draft {
  return {
    values: valuesFromItem(item),
    bookDiscovery:
      item.type === "book" ? itemToBookDiscoveryValues(item) : emptyBookDiscoveryFieldValues(),
    movieDiscovery:
      item.type === "movie" ? itemToMovieDiscoveryValues(item) : emptyMovieDiscoveryFieldValues(),
  };
}

const serialize = (draft: Draft): string => JSON.stringify(draft);

/** Edit mode body (016 US6): every field of the item, grouped under section labels. */
export function ItemDetailForm({
  item,
  onSave,
  onSaved,
  onDirtyChange,
  formId,
  onLibraryChange,
  tagSuggestions,
}: ItemDetailFormProps) {
  const [draft, setDraft] = useState<Draft>(() => draftFromItem(item));
  const baseline = useRef(serialize(draft));
  const [titleError, setTitleError] = useState<string | undefined>();
  const [pagesReadError, setPagesReadError] = useState<string | undefined>();
  const [loanError, setLoanError] = useState<string | undefined>();
  const [artistError, setArtistError] = useState<string | undefined>();
  const [precisionError, setPrecisionError] = useState<string | undefined>();
  /** A text over the 50 000-character cap: said here rather than failing on write or sync. */
  const [textError, setTextError] = useState<string | undefined>();
  const textErrorRef = useRef<HTMLParagraphElement>(null);
  const [saving, setSaving] = useState(false);
  const { values } = draft;

  const setValues = useCallback((next: FieldValues | ((current: FieldValues) => FieldValues)) => {
    setDraft((current) => ({
      ...current,
      values: typeof next === "function" ? next(current.values) : next,
    }));
  }, []);

  useEffect(() => {
    onDirtyChange?.(serialize(draft) !== baseline.current);
  }, [draft, onDirtyChange]);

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
      setDraft((current) => {
        const recipe = current.values as RecipeFieldValues;
        if (recipe.cookbookQuery !== "") return current;
        const next = {
          ...current,
          values: {
            ...recipe,
            cookbookQuery: cookbook.title,
            cookbookAuthor: cookbook.author ?? "",
            cookbookIsbn: cookbook.isbn ?? "",
            sourceSectionOpen: true,
          },
        };
        // Filling in the stored cookbook is not an edit.
        baseline.current = serialize(next);
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [item.type, item.cookbookId, item.id]);

  const save = useCallback(async () => {
    const errors = validateFieldValues(item, values);
    setTitleError(errors.titleError);
    setPagesReadError(errors.pagesReadError);
    setLoanError(errors.loanError);
    setArtistError(errors.artistError);
    setPrecisionError(errors.precisionError);
    if (
      errors.titleError ||
      errors.artistError ||
      errors.pagesReadError ||
      errors.loanError ||
      errors.precisionError
    ) {
      return;
    }
    const recipeValues = item.type === "recipe" ? (values as RecipeFieldValues) : null;
    const patch: ItemPatch = recipeValues
      ? recipeValuesToPatch(recipeValues)
      : {
          ...patchFromValues(item, values),
          ...(item.type === "book" ? bookDiscoveryValuesToPatch(draft.bookDiscovery) : {}),
          ...(item.type === "movie" ? movieDiscoveryValuesToPatch(draft.movieDiscovery) : {}),
        };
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
        // 017: « Conseillé par » / « Prêté à » typed text finds or creates its person.
        const { people } = await getPeoplePlacesUseCases();
        Object.assign(
          patch,
          await peoplePatchFromValues(item, values, people, localCalendarDate()),
        );
        updated = await onSave(patch);
      }
      baseline.current = serialize(draft);
      onDirtyChange?.(false);
      onSaved?.(updated);
    } finally {
      setSaving(false);
    }
  }, [item, onSave, onSaved, onDirtyChange, values, draft]);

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
      {item.type === "book" ? (
        <BookDetailSections
          item={item as Item & { type: "book" }}
          values={values}
          discoveryValues={draft.bookDiscovery}
          onValuesChange={setValues}
          onDiscoveryChange={(bookDiscovery) =>
            setDraft((current) => ({ ...current, bookDiscovery }))
          }
          onSave={onSave}
          onLibraryChange={onLibraryChange}
          onLoanReturned={(next) => {
            baseline.current = serialize({ ...draft, values: next });
            setValues(next);
          }}
          tagSuggestions={tagSuggestions}
          titleError={titleError}
          pagesReadError={pagesReadError}
          loanError={loanError}
          onClearTitleError={clearTitle}
          onClearPagesReadError={() => setPagesReadError(undefined)}
          onClearLoanError={() => setLoanError(undefined)}
        />
      ) : null}
      {item.type === "movie" ? (
        <MovieDetailSections
          movieItem={item as Item & { type: "movie" }}
          values={values}
          discoveryValues={draft.movieDiscovery}
          onValuesChange={setValues}
          onDiscoveryChange={(movieDiscovery) =>
            setDraft((current) => ({ ...current, movieDiscovery }))
          }
          tagSuggestions={tagSuggestions}
          titleError={titleError}
          onClearTitleError={clearTitle}
        />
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
