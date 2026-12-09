"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { ItemType } from "@/domain/item";
import { t } from "@/i18n";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { BookIsbnLookup } from "@/components/quick-add/book-isbn-lookup";
import { BookScanEntry } from "@/components/quick-add/book-scan-entry";
import { MovieCatalogFlow } from "@/components/movies/movie-catalog-flow";
import {
  BookFields,
  bookFieldValuesToExtra,
  emptyBookFieldValues,
  type BookFieldValues,
  MovieFields,
  movieFieldValuesToExtra,
  emptyMovieFieldValues,
  type MovieFieldValues,
  MusicArtistFields,
  musicArtistFieldValuesToExtra,
  emptyMusicArtistFieldValues,
  type MusicArtistFieldValues,
  MusicTrackFields,
  musicTrackFieldValuesToExtra,
  emptyMusicTrackFieldValues,
  type MusicTrackFieldValues,
  RecipeFields,
  recipeFieldValuesToExtra,
  recipeSourcePayloadFromValues,
  emptyRecipeFieldValues,
  type RecipeFieldValues,
  ShoppingFields,
  shoppingFieldValuesToExtra,
  emptyShoppingFieldValues,
  type ShoppingFieldValues,
} from "@/components/fields";

export type QuickAddItemKind = ItemType;

const TYPE_OPTIONS: QuickAddItemKind[] = [
  "shopping",
  "book",
  "movie",
  "recipe",
  "music_artist",
  "music_track",
];

const typeLabel = (kind: QuickAddItemKind): string => {
  const map: Record<QuickAddItemKind, Parameters<typeof t>[0]> = {
    shopping: "type.shopping",
    book: "type.book",
    movie: "type.movie",
    recipe: "type.recipe",
    music_artist: "type.music_artist",
    music_track: "type.music_track",
  };
  return t(map[kind]);
};

type FieldValues =
  | ShoppingFieldValues
  | BookFieldValues
  | MovieFieldValues
  | MusicArtistFieldValues
  | MusicTrackFieldValues
  | RecipeFieldValues;

function emptyFields(kind: QuickAddItemKind): FieldValues {
  switch (kind) {
    case "shopping":
      return emptyShoppingFieldValues();
    case "book":
      return emptyBookFieldValues();
    case "movie":
      return emptyMovieFieldValues();
    case "music_artist":
      return emptyMusicArtistFieldValues();
    case "music_track":
      return emptyMusicTrackFieldValues();
    case "recipe":
      return emptyRecipeFieldValues();
  }
}

function titleFromValues(values: FieldValues): string {
  return values.title;
}

type QuickAddContextValue = {
  openQuickAdd: (presetType?: QuickAddItemKind) => void;
};

const QuickAddContext = createContext<QuickAddContextValue | null>(null);

export function useQuickAdd(): QuickAddContextValue {
  const value = useContext(QuickAddContext);
  if (value === null) {
    throw new Error("useQuickAdd must be used within QuickAddProvider");
  }
  return value;
}

function initialDraftState(): {
  step: "pick-type" | "form";
  kind: QuickAddItemKind | null;
  values: FieldValues;
  titleError: undefined;
  artistError: undefined;
  submitting: false;
} {
  return {
    step: "pick-type",
    kind: null,
    values: emptyShoppingFieldValues(),
    titleError: undefined,
    artistError: undefined,
    submitting: false,
  };
}

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"pick-type" | "form">("pick-type");
  const [kind, setKind] = useState<QuickAddItemKind | null>(null);
  const [values, setValues] = useState<FieldValues>(emptyShoppingFieldValues());
  const [titleError, setTitleError] = useState<string | undefined>();
  const [artistError, setArtistError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const resetDraft = useCallback(() => {
    const initial = initialDraftState();
    setStep(initial.step);
    setKind(initial.kind);
    setValues(initial.values);
    setTitleError(initial.titleError);
    setArtistError(initial.artistError);
    setSubmitting(initial.submitting);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    resetDraft();
  }, [resetDraft]);

  useEffect(() => {
    if (!open) resetDraft();
  }, [open, resetDraft]);

  const beginWithType = useCallback((next: QuickAddItemKind) => {
    setKind(next);
    setValues(emptyFields(next));
    setTitleError(undefined);
    setArtistError(undefined);
    setStep("form");
  }, []);

  const openQuickAdd = useCallback(
    (presetType?: QuickAddItemKind) => {
      if (presetType !== undefined) {
        beginWithType(presetType);
      } else {
        resetDraft();
      }
      setOpen(true);
    },
    [beginWithType, resetDraft],
  );

  const pickType = useCallback(
    (next: QuickAddItemKind) => {
      beginWithType(next);
    },
    [beginWithType],
  );

  const updateValues = useCallback((next: FieldValues) => {
    setValues(next);
    setTitleError(undefined);
    setArtistError(undefined);
  }, []);

  const submit = useCallback(async () => {
    if (kind === null) return;
    const trimmedTitle = titleFromValues(values).trim();
    if (!trimmedTitle) {
      setTitleError(t("validation.titleRequired"));
      return;
    }
    if (kind === "music_track") {
      const artist = (values as MusicTrackFieldValues).artist.trim();
      if (!artist) {
        setArtistError(t("validation.artistRequired"));
        return;
      }
    }
    setSubmitting(true);
    try {
      const { getItemUseCases } = await import("@/composition/client");
      const useCases = await getItemUseCases();
      switch (kind) {
        case "shopping":
          await useCases.createItem(
            kind,
            trimmedTitle,
            shoppingFieldValuesToExtra(values as ShoppingFieldValues),
          );
          break;
        case "book":
          await useCases.createItem(
            kind,
            trimmedTitle,
            bookFieldValuesToExtra(values as BookFieldValues),
          );
          break;
        case "movie":
          await useCases.createItem(
            kind,
            trimmedTitle,
            movieFieldValuesToExtra(values as MovieFieldValues),
          );
          break;
        case "music_artist":
          await useCases.createItem(
            kind,
            trimmedTitle,
            musicArtistFieldValuesToExtra(values as MusicArtistFieldValues),
          );
          break;
        case "music_track":
          await useCases.createItem(
            kind,
            trimmedTitle,
            musicTrackFieldValuesToExtra(values as MusicTrackFieldValues),
          );
          break;
        case "recipe":
          await useCases.createRecipe(
            trimmedTitle,
            recipeFieldValuesToExtra(values as RecipeFieldValues),
            recipeSourcePayloadFromValues(values as RecipeFieldValues),
          );
          break;
      }
      close();
    } catch {
      setTitleError(t("validation.titleRequired"));
      setSubmitting(false);
    }
  }, [close, kind, values]);

  const sheetTitle =
    step === "pick-type" || kind === null ? t("nav.quickAdd") : typeLabel(kind);

  const renderFields = () => {
    if (kind === null) return null;
    switch (kind) {
      case "shopping":
        return (
          <ShoppingFields
            values={values as ShoppingFieldValues}
            onChange={updateValues}
            titleError={titleError}
          />
        );
      case "book":
        return (
          <>
            <BookScanEntry onSaved={close} />
            <BookIsbnLookup onSaved={close} />
            <BookFields
              values={values as BookFieldValues}
              onChange={updateValues}
              titleError={titleError}
            />
          </>
        );
      case "movie":
        return (
          <>
            <MovieCatalogFlow
              onSaved={close}
              onManualAdd={(title) =>
                updateValues({ ...(values as MovieFieldValues), title })
              }
            />
            <MovieFields
              values={values as MovieFieldValues}
              onChange={updateValues}
              titleError={titleError}
            />
          </>
        );
      case "music_artist":
        return (
          <MusicArtistFields
            values={values as MusicArtistFieldValues}
            onChange={updateValues}
            titleError={titleError}
          />
        );
      case "music_track":
        return (
          <MusicTrackFields
            values={values as MusicTrackFieldValues}
            onChange={updateValues}
            titleError={titleError}
            artistError={artistError}
          />
        );
      case "recipe":
        return (
          <RecipeFields
            values={values as RecipeFieldValues}
            onChange={updateValues}
            titleError={titleError}
          />
        );
    }
  };

  const contextValue = useMemo(() => ({ openQuickAdd }), [openQuickAdd]);

  return (
    <QuickAddContext.Provider value={contextValue}>
      {children}
      <BottomSheet open={open} onClose={close} title={sheetTitle}>
        <div key={open ? `${step}-${kind ?? "pick"}` : "closed"}>
        {step === "pick-type" ? (
          <ul className="flex flex-col gap-2">
            {TYPE_OPTIONS.map((option) => (
              <li key={option}>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full justify-start!"
                  onClick={() => pickType(option)}
                >
                  {typeLabel(option)}
                </Button>
              </li>
            ))}
          </ul>
        ) : kind !== null ? (
          <div className="flex flex-col gap-3">
            {renderFields()}
            <Button type="button" disabled={submitting} onClick={() => void submit()}>
              {t("action.add")}
            </Button>
          </div>
        ) : null}
        </div>
      </BottomSheet>
    </QuickAddContext.Provider>
  );
}
