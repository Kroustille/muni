import { ITEM_TITLE_MAX_LENGTH, type Item, type ItemPatch } from "@/domain/item";
import {
  clearedFinishDatePatch,
  finishDateChoiceOf,
  finishDatePatch,
  type FinishableType,
  type FinishDateChoice,
} from "@/domain/item-finish";
import {
  loanReturnPatch,
  pagesReadApplicable,
  validateLoanPair,
} from "@/application/books/book-pause-lending";
import {
  bookPagesReadFromValues,
  type BookFieldValues,
  type MovieFieldValues,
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
  EMPTY_PERSON_VALUE,
  resolvePersonValue,
  storedPersonValue,
  type PersonFieldValue,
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

export function itemToBookValues(item: Item): BookFieldValues {
  return {
    title: item.title,
    author: item.author ?? "",
    status: item.status as BookFieldValues["status"],
    rating: item.rating,
    recommendedBy: storedPersonValue(item.recommendedByPersonId, item.recommendedBy),
    notes: item.notes ?? "",
    tags: item.tags ? [...item.tags] : [],
    seriesName: item.seriesName ?? "",
    seriesPosition:
      item.seriesPosition !== null && item.seriesPosition !== undefined
        ? String(item.seriesPosition)
        : "",
    pagesRead:
      item.pagesRead != null && pagesReadApplicable(item.status as BookFieldValues["status"])
        ? String(item.pagesRead)
        : "",
    loanedTo: storedPersonValue(item.loanedToPersonId, item.loanedTo),
    loanedAt: item.loanedAt ?? "",
    finish: finishDateChoiceOf(item, todayIsoDate()),
    notOwned: item.notOwned === true,
  };
}

/**
 * Finish-date side of a form save: the « Terminé quand ? » answer while finished (none left
 * unanswered keeps what is stored), cleared on any other status.
 */
function finishFromValues(
  type: FinishableType,
  finished: boolean,
  finish: FinishDateChoice | null | undefined,
): ItemPatch {
  if (!finished) return clearedFinishDatePatch(type);
  return finish ? finishDatePatch(type, finish, todayIsoDate()) : {};
}

export function bookValuesToPatch(
  values: BookFieldValues,
  pageCount: number | null = null,
): ItemPatch {
  const patch: ItemPatch = {
    title: values.title.trim(),
    author: optionalText(values.author),
    status: values.status,
    notes: optionalText(values.notes),
  };
  if (values.status === "read") {
    patch.rating = values.rating;
  }
  const tags = values.tags.map((tag) => tag.trim()).filter((tag) => tag !== "");
  patch.tags = tags.length === 0 ? null : tags;
  patch.seriesName = optionalText(values.seriesName);
  const positionRaw = values.seriesPosition.trim();
  if (positionRaw === "") {
    patch.seriesPosition = null;
  } else {
    const position = Number(positionRaw);
    if (!Number.isNaN(position)) patch.seriesPosition = position;
  }
  const { pagesRead } = bookPagesReadFromValues(values, pageCount);
  patch.pagesRead = pagesRead;
  // Only a changed mention gets a new stamp: the item write skips unchanged fields.
  if (values.notOwned !== undefined) patch.notOwned = values.notOwned;
  return { ...patch, ...finishFromValues("book", values.status === "read", values.finish) };
}

const hasPerson = (value: PersonFieldValue): boolean =>
  value.personId !== null || value.name.trim() !== "";

/**
 * 017: « Conseillé par » and « Prêté à » as people (FR-006). Text typed without picking finds or
 * creates its person; the legacy text is cleared; a borrower set without a day is lent today.
 */
export async function peoplePatchFromValues(
  item: Item,
  values: FieldValues,
  people: { findOrCreate(name: string): Promise<{ id: string }> },
  today: string,
): Promise<ItemPatch> {
  const patch: ItemPatch = {};
  if (
    (RECOMMENDER_ITEM_TYPES as readonly string[]).includes(item.type) &&
    "recommendedBy" in values
  ) {
    patch.recommendedByPersonId = await resolvePersonValue(values.recommendedBy, people);
    patch.recommendedBy = null;
  }
  if (item.type === "book" && "loanedTo" in values) {
    const borrower = await resolvePersonValue(values.loanedTo, people);
    patch.loanedToPersonId = borrower;
    patch.loanedTo = null;
    patch.loanedAt = borrower === null ? null : (optionalText(values.loanedAt) ?? today);
  }
  return patch;
}

export function clearBookLoanInValues(values: BookFieldValues): BookFieldValues {
  return { ...values, loanedTo: EMPTY_PERSON_VALUE, loanedAt: "" };
}

export function bookLoanReturnPatch(): ItemPatch {
  return loanReturnPatch();
}

function todayIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function itemToMovieValues(item: Item): MovieFieldValues {
  return {
    title: item.title,
    status: item.status as MovieFieldValues["status"],
    rating: item.rating,
    recommendedBy: storedPersonValue(item.recommendedByPersonId, item.recommendedBy),
    notes: item.notes ?? "",
    tags: item.tags ? [...item.tags] : [],
    franchiseName: item.franchiseName ?? "",
    franchiseOrder:
      item.franchiseOrder !== null && item.franchiseOrder !== undefined
        ? String(item.franchiseOrder)
        : "",
    watchedAt: item.watchedAt ?? "",
    finish: finishDateChoiceOf(item, todayIsoDate()),
  };
}

export function movieValuesToPatch(values: MovieFieldValues): ItemPatch {
  const patch: ItemPatch = {
    title: values.title.trim(),
    status: values.status,
    notes: optionalText(values.notes),
  };
  if (values.status === "watched") {
    patch.rating = values.rating;
  }
  Object.assign(patch, finishFromValues("movie", values.status === "watched", values.finish));
  const tags = values.tags.map((tag) => tag.trim()).filter((tag) => tag !== "");
  patch.tags = tags.length === 0 ? null : tags;
  patch.franchiseName = optionalText(values.franchiseName);
  const orderRaw = values.franchiseOrder.trim();
  if (orderRaw === "") {
    patch.franchiseOrder = null;
  } else {
    const order = Number(orderRaw);
    if (!Number.isNaN(order)) patch.franchiseOrder = order;
  }
  return patch;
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
  | BookFieldValues
  | MovieFieldValues
  | MusicArtistFieldValues
  | MusicTrackFieldValues
  | RecipeFieldValues
  | IdeaFieldValues;

/**
 * 021: an idea has its own page (`idea-detail.tsx`), which writes its text through
 * `updateIdeaText`; the generic form only ever reads it.
 */
export type IdeaFieldValues = { title: string; notes: string };

export function valuesFromItem(item: Item): FieldValues {
  switch (item.type) {
    case "shopping":
      return itemToShoppingValues(item);
    case "book":
      return itemToBookValues(item);
    case "movie":
      return itemToMovieValues(item);
    case "recipe":
      return itemToRecipeValues(item);
    case "music_artist":
      return itemToMusicArtistValues(item);
    case "music_track":
      return itemToMusicTrackValues(item);
    case "idea":
      return { title: item.title, notes: item.notes ?? "" };
  }
}

export function patchFromValues(item: Item, values: FieldValues): ItemPatch {
  switch (item.type) {
    case "shopping":
      return shoppingValuesToPatch(values as ShoppingFieldValues);
    case "book":
      return bookValuesToPatch(values as BookFieldValues, item.pageCount);
    case "movie":
      return movieValuesToPatch(values as MovieFieldValues);
    case "recipe":
      return recipeValuesToPatch(values as RecipeFieldValues);
    case "music_artist":
      return {
        ...musicArtistValuesToPatch(values as MusicArtistFieldValues),
        title: values.title.trim(),
      };
    case "music_track":
      return musicTrackValuesToPatch(values as MusicTrackFieldValues);
    case "idea":
      // The title and the text are written together by `updateIdeaText`, never field by field.
      return {};
  }
}

export function validateFieldValues(
  item: Item,
  values: FieldValues,
): {
  titleError?: string;
  artistError?: string;
  pagesReadError?: string;
  loanError?: string;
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
  if (item.type === "book") {
    const book = values as BookFieldValues;
    const { error } = bookPagesReadFromValues(book, item.pageCount);
    if (error) {
      return { pagesReadError: error };
    }
    const borrower = hasPerson(book.loanedTo) ? book.loanedTo.name || "?" : null;
    const loanError = validateLoanPair(
      borrower,
      optionalText(book.loanedAt),
      book.loanedTo.personId,
    );
    if (loanError) {
      return { loanError: t("validation.loanInvalid") };
    }
  }
  if (item.type === "music_track") {
    const artist = (values as MusicTrackFieldValues).artist.trim();
    if (!artist) {
      return { artistError: t("validation.artistRequired") };
    }
  }
  return {};
}
