import { ITEM_TITLE_MAX_LENGTH, type Item, type ItemPatch } from "@/domain/item";
import {
  type MusicArtistFieldValues,
  musicArtistFieldValuesToExtra,
  type MusicTrackFieldValues,
  musicTrackFieldValuesToExtra,
  type RecipeFieldValues,
  type ShoppingFieldValues,
} from "@/components/fields";
import { shoppingQuantityFromValues } from "@/components/fields/shopping-fields";
import { shoppingQuantityOf, shoppingQuantityPatch } from "@/domain/shopping/item-quantity";
import { decimalText, PRECISION_MAX_LENGTH } from "@/domain/shopping/quantity";
import {
  resolvePersonValue,
  storedPersonValue,
} from "@/application/people-places/person-field-value";
import { RECOMMENDER_ITEM_TYPES } from "@/domain/entity-link";
import { t } from "@/i18n";

function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** 025: the form reads the line's quantity as D5 does (`shoppingQuantityOf`). */
export function itemToShoppingValues(item: Item): ShoppingFieldValues {
  const quantity = shoppingQuantityOf(item);
  return {
    title: item.title,
    amount: decimalText(quantity.hundredths),
    unit: quantity.unit,
    note: quantity.note ?? "",
  };
}

/** The title and the whole quantity group; `items.ts` stamps the group as one (D3). */
export function shoppingValuesToPatch(values: ShoppingFieldValues): ItemPatch {
  return {
    title: values.title.trim(),
    ...shoppingQuantityPatch(shoppingQuantityFromValues(values)),
  };
}

/**
 * A précision over 80 characters (D10) is refused when typed; one kept from before 025 and left
 * as it is still saves.
 */
function shoppingPrecisionIssue(item: Item, values: ShoppingFieldValues): boolean {
  const note = values.note.trim();
  return note.length > PRECISION_MAX_LENGTH && note !== shoppingQuantityOf(item).note;
}

/**
 * 017: « Conseillé par » as a person (FR-006). Text typed without picking finds or creates its
 * person; the legacy text is cleared.
 */
export async function peoplePatchFromValues(
  item: Item,
  values: FieldValues,
  people: { findOrCreate(name: string): Promise<{ id: string }> },
): Promise<ItemPatch> {
  if (
    !(RECOMMENDER_ITEM_TYPES as readonly string[]).includes(item.type) ||
    !("recommendedBy" in values)
  ) {
    return {};
  }
  return {
    recommendedByPersonId: await resolvePersonValue(values.recommendedBy, people),
    recommendedBy: null,
  };
}

export function itemToRecipeValues(item: Item): RecipeFieldValues {
  return {
    title: item.title,
    ingredients: item.ingredients ?? [],
    steps: item.steps ?? [],
    notes: item.notes ?? "",
    cookbookId: item.cookbookId,
    cookbookQuery: "",
    pendingCookbookTitle: null,
    sourcePage: item.sourcePage ?? "",
    cookbookAuthor: "",
    cookbookIsbn: "",
    storedCookbook: null,
    sourceSectionOpen: item.cookbookId !== null,
  };
}

export function itemToMusicArtistValues(item: Item): MusicArtistFieldValues {
  return {
    title: item.title,
    rating: item.rating,
    recommendedBy: storedPersonValue(item.recommendedByPersonId, item.recommendedBy),
    notes: item.notes ?? "",
    spotifyUrl: item.spotifyUrl ?? "",
    soundcloudUrl: item.soundcloudUrl ?? "",
  };
}

export function musicArtistValuesToPatch(values: MusicArtistFieldValues): ItemPatch {
  return musicArtistFieldValuesToExtra(values) as ItemPatch;
}

export function itemToMusicTrackValues(item: Item): MusicTrackFieldValues {
  return {
    title: item.title,
    artist: item.artist ?? "",
    album: item.album ?? "",
    releaseYear: item.releaseYear !== null ? String(item.releaseYear) : "",
    status: (item.status ?? "to_listen") as MusicTrackFieldValues["status"],
    rating: item.rating,
    recommendedBy: storedPersonValue(item.recommendedByPersonId, item.recommendedBy),
    notes: item.notes ?? "",
    spotifyUrl: item.spotifyUrl ?? "",
    soundcloudUrl: item.soundcloudUrl ?? "",
  };
}

export function musicTrackValuesToPatch(values: MusicTrackFieldValues): ItemPatch {
  return {
    ...musicTrackFieldValuesToExtra(values),
    title: values.title.trim(),
  };
}

export function recipeValuesToPatch(values: RecipeFieldValues): ItemPatch {
  const ingredients = values.ingredients
    .map((row) => ({ quantity: row.quantity.trim(), name: row.name.trim() }))
    .filter((row) => row.quantity !== "" || row.name !== "");
  const steps = values.steps.map((step) => step.trim()).filter((step) => step !== "");
  return {
    title: values.title.trim(),
    notes: optionalText(values.notes),
    ingredients: ingredients.length === 0 ? null : ingredients,
    steps: steps.length === 0 ? null : steps,
  };
}

export type FieldValues =
  | ShoppingFieldValues
  | MusicArtistFieldValues
  | MusicTrackFieldValues
  | RecipeFieldValues
  | FormlessValues;

/**
 * The types the generic form is never opened for: an idea has its own page (`idea-detail.tsx`,
 * 021), a book and a film are edited where they are read (028).
 */
export type FormlessValues = { title: string; notes: string };

export function valuesFromItem(item: Item): FieldValues {
  switch (item.type) {
    case "shopping":
      return itemToShoppingValues(item);
    case "recipe":
      return itemToRecipeValues(item);
    case "music_artist":
      return itemToMusicArtistValues(item);
    case "music_track":
      return itemToMusicTrackValues(item);
    case "book":
    case "movie":
    case "idea":
      return { title: item.title, notes: item.notes ?? "" };
  }
}

export function patchFromValues(item: Item, values: FieldValues): ItemPatch {
  switch (item.type) {
    case "shopping":
      return shoppingValuesToPatch(values as ShoppingFieldValues);
    case "recipe":
      return recipeValuesToPatch(values as RecipeFieldValues);
    case "music_artist":
      return {
        ...musicArtistValuesToPatch(values as MusicArtistFieldValues),
        title: values.title.trim(),
      };
    case "music_track":
      return musicTrackValuesToPatch(values as MusicTrackFieldValues);
    case "book":
    case "movie":
    case "idea":
      return {};
  }
}

export function validateFieldValues(
  item: Item,
  values: FieldValues,
): {
  titleError?: string;
  artistError?: string;
  precisionError?: string;
} {
  const trimmedTitle = values.title.trim();
  if (!trimmedTitle) {
    return { titleError: t("validation.titleRequired") };
  }
  if (trimmedTitle.length > ITEM_TITLE_MAX_LENGTH) {
    return { titleError: t("validation.titleTooLong") };
  }
  if (item.type === "shopping" && shoppingPrecisionIssue(item, values as ShoppingFieldValues)) {
    return { precisionError: t("shopping.precision.tooLong") };
  }
  if (item.type === "music_track") {
    const artist = (values as MusicTrackFieldValues).artist.trim();
    if (!artist) {
      return { artistError: t("validation.artistRequired") };
    }
  }
  return {};
}
