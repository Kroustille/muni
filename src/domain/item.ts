import { z } from "zod";

import { cookedDatesSchema, isValidCookedDate } from "./item-recipe";
import { isValidHttpsUrl } from "./external-url";
import {
  ITEM_TEXT_MAX_LENGTH,
  ITEM_TITLE_MAX_LENGTH,
  itemTextSchema,
  TEXT_LIST_TOO_LONG,
  textListLength,
  withinTextBudget,
} from "./item-limits";
import { isValidMusicBrainzId } from "./musicbrainz";
import { calendarDateSchema } from "./memories-growth-shared";
import {
  BOOK_ITEM_FIELD_KEYS,
  BOOK_MOODS,
  BOOK_PACES,
  BOOK_STATUSES,
  bookItemShapeFields,
  finishedOnSchema,
  refineBookItem,
  type BookMood,
  type BookPace,
  type BookStatus,
} from "./item-book";
import {
  EPISODE_KEY_PATTERN,
  MEDIA_KINDS,
  MOVIE_ITEM_FIELD_KEYS,
  MOVIE_MOODS,
  MOVIE_PACES,
  MOVIE_STATUSES,
  movieItemShapeFields,
  refineMovieItem,
  type EpisodeProgressEntry,
  type EpisodeProgressMap,
  type MediaKind,
  type MovieMood,
  type MoviePace,
  type MovieStatus,
  type StreamingProvider,
} from "./item-movie";
import { WISHLIST_ITEM_TYPES } from "./wishlist";
import { itemLinksSchema, type ItemEntityLink } from "./entity-link";
import { knownFieldStamps, knownKeys } from "./wire-tolerance";
import { compareHlc, parseHlc } from "./clock";
import { localCalendarDate } from "./music-practice-dates";
import { QUANTITY_UNITS, type QuantityUnit } from "./units";
import { QUANTITY_MAX_HUNDREDTHS } from "./shopping/quantity";

export { ITEM_TEXT_MAX_LENGTH, ITEM_TITLE_MAX_LENGTH };
export { BOOK_MOODS, BOOK_PACES, BOOK_STATUSES, type BookMood, type BookPace, type BookStatus };
export {
  EPISODE_KEY_PATTERN,
  MEDIA_KINDS,
  MOVIE_MOODS,
  MOVIE_PACES,
  MOVIE_STATUSES,
  type EpisodeProgressEntry,
  type EpisodeProgressMap,
  type MediaKind,
  type MovieMood,
  type MoviePace,
  type MovieStatus,
  type StreamingProvider,
};

export const ITEM_TYPES = [
  "shopping",
  "book",
  "movie",
  "recipe",
  "music_artist",
  "music_track",
  "idea",
] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

const STATUSES = {
  shopping: [],
  book: BOOK_STATUSES,
  movie: MOVIE_STATUSES,
  recipe: [],
  music_artist: [],
  music_track: ["to_listen", "listened"],
  idea: ["open", "realized", "archived"],
} as const satisfies Record<ItemType, readonly string[]>;

export type MusicTrackStatus = (typeof STATUSES.music_track)[number];
/** 021: an idea is open (null reads as open), realised or archived; any state moves to any other. */
export const IDEA_STATUSES = STATUSES.idea;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];
export type ItemStatus = BookStatus | MovieStatus | MusicTrackStatus | IdeaStatus;

export function statusesFor(type: ItemType): readonly string[] {
  return STATUSES[type];
}

export function defaultStatus(type: ItemType): ItemStatus | null {
  return (STATUSES[type][0] as ItemStatus | undefined) ?? null;
}

/** « p. 42–44 »: where a recipe is in its ouvrage. */
export const RECIPE_SOURCE_PAGE_MAX = 100;

export type Ingredient = { quantity: string; name: string };

export type Item = {
  id: string;
  type: ItemType;
  title: string;
  createdAt: string;
  author: string | null;
  status: ItemStatus | null;
  recommendedBy: string | null;
  rating: number | null;
  notes: string | null;
  quantity: string | null;
  checked: boolean;
  ingredients: Ingredient[] | null;
  steps: string[] | null;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
  isbn: string | null;
  synopsis: string | null;
  genres: string[] | null;
  publicationYear: number | null;
  publisher: string | null;
  pageCount: number | null;
  workId: string | null;
  tags: string[] | null;
  seriesName: string | null;
  seriesPosition: number | null;
  pagesRead: number | null;
  loanedTo: string | null;
  loanedAt: string | null;
  mood: BookMood | null;
  pace: BookPace | null;
  franchiseId: string | null;
  franchiseName: string | null;
  franchiseOrder: number | null;
  watchedAt: string | null;
  episodeProgress: EpisodeProgressMap | null;
  nextEpisodeKey: string | null;
  streamingProviders: StreamingProvider[] | null;
  director: string | null;
  cast: string[] | null;
  imdbId: string | null;
  releaseYear: number | null;
  catalogRating: number | null;
  mediaKind: MediaKind | null;
  artist: string | null;
  album: string | null;
  musicBrainzArtistId: string | null;
  musicBrainzRecordingId: string | null;
  spotifyUrl: string | null;
  soundcloudUrl: string | null;
  cookbookId: string | null;
  sourcePage: string | null;
  cookedDates: string[] | null;
  /** Books: the day it was read (« Terminé quand ? », item-finish.ts). */
  finishedOn: string | null;
  /** Books, films, series: finished on a day the user no longer knows. */
  finishDateUnknown: boolean;
  /** Books (018): « Pas encore chez moi », on the wishlist; independent of the status. */
  notOwned: boolean;
  /** Ideas (021): the last Aujourd'hui day the idea came back (`YYYY-MM-DD`). */
  resurfacedOn: string | null;
  /** Ideas (021): « Plus tard » keeps the idea asleep while this day is after today. */
  snoozedUntil: string | null;
  /** « Conseillé par » (017): the person who recommended it; replaces the legacy text. */
  recommendedByPersonId: string | null;
  /** Books (017): « Prêté à » a person, with `loanedAt`; replaces the legacy text. */
  loanedToPersonId: string | null;
  /** People and places linked to the item (017), ≤ 20; never on shopping items or ideas. */
  links: ItemEntityLink[] | null;
  /** Ideas (024): the code project the idea belongs to, or null (a free idea). */
  projectId: string | null;
  /** Ideas (024): order key among the project's open ideas (`project-rank.ts`). */
  projectRank: string | null;
  /** Ideas (024): the realization day (`YYYY-MM-DD`), written with the status (one stamp). */
  realizedOn: string | null;
  /**
   * Shopping (025): how many, in hundredths (1 … 999 900), with `quantityUnit`; both null is the
   * default (1, no unit). Written with `quantityNote` and the legacy `quantity` as one group
   * (`SHOPPING_QUANTITY_FIELDS`, one stamp); read through `shoppingQuantityOf`.
   */
  quantityHundredths: number | null;
  /** Shopping (025): the unit of `quantityHundredths`, null exactly when it is null. */
  quantityUnit: QuantityUnit | null;
  /** Shopping (025): the précision (« bio », « le moins cher »). */
  quantityNote: string | null;
};

/**
 * 025 (plan D3): a shopping line's quantity, number, unit, précision and the pre-025 text kept in
 * step, is always written together with one stamp, so concurrent edits win together (FR-030).
 */
export const SHOPPING_QUANTITY_FIELDS = [
  "quantityHundredths",
  "quantityUnit",
  "quantityNote",
  "quantity",
] as const satisfies readonly (keyof Item)[];

const FIELDS_BY_TYPE: Record<ItemType, readonly (keyof Item)[]> = {
  shopping: ["quantity", "checked", "quantityHundredths", "quantityUnit", "quantityNote"],
  book: BOOK_ITEM_FIELD_KEYS,
  movie: MOVIE_ITEM_FIELD_KEYS,
  recipe: ["notes", "ingredients", "steps", "cookbookId", "sourcePage", "cookedDates", "links"],
  music_artist: [
    "recommendedBy",
    "rating",
    "notes",
    "musicBrainzArtistId",
    "spotifyUrl",
    "soundcloudUrl",
    "recommendedByPersonId",
    "links",
  ],
  music_track: [
    "artist",
    "album",
    "releaseYear",
    "status",
    "recommendedBy",
    "rating",
    "notes",
    "musicBrainzRecordingId",
    "spotifyUrl",
    "soundcloudUrl",
    "recommendedByPersonId",
    "links",
  ],
  idea: [
    "notes",
    "status",
    "resurfacedOn",
    "snoozedUntil",
    "projectId",
    "projectRank",
    "realizedOn",
  ],
};

export const TYPE_SPECIFIC_FIELDS = [
  "author",
  "status",
  "recommendedBy",
  "rating",
  "notes",
  "quantity",
  "ingredients",
  "steps",
  "isbn",
  "synopsis",
  "genres",
  "publicationYear",
  "publisher",
  "pageCount",
  "workId",
  "tags",
  "seriesName",
  "seriesPosition",
  "pagesRead",
  "loanedTo",
  "loanedAt",
  "mood",
  "pace",
  "franchiseId",
  "franchiseName",
  "franchiseOrder",
  "watchedAt",
  "episodeProgress",
  "nextEpisodeKey",
  "streamingProviders",
  "director",
  "cast",
  "imdbId",
  "releaseYear",
  "catalogRating",
  "mediaKind",
  "artist",
  "album",
  "musicBrainzArtistId",
  "musicBrainzRecordingId",
  "spotifyUrl",
  "soundcloudUrl",
  "cookbookId",
  "sourcePage",
  "cookedDates",
  "finishedOn",
  "resurfacedOn",
  "snoozedUntil",
  "recommendedByPersonId",
  "loanedToPersonId",
  "links",
  "projectId",
  "projectRank",
  "realizedOn",
  "quantityHundredths",
  "quantityUnit",
  "quantityNote",
] as const satisfies readonly (keyof Item)[];

/** Types whose finish day can be unknown (« Je ne sais plus »). */
const FINISH_DATE_UNKNOWN_TYPES: readonly ItemType[] = ["book", "movie"];

const timestamp = z.iso.datetime({ offset: true });

/** 024: an idea's order key among its project's open ideas (base-62, `project-rank.ts`). */
export const PROJECT_RANK_PATTERN = /^[0-9A-Za-z]{1,64}$/u;
const projectRankSchema = z.string().regex(PROJECT_RANK_PATTERN);
const text = itemTextSchema;
/** 025: whole hundredths of 1 … 9999 (plan D1). */
const quantityHundredthsSchema = z.number().int().min(1).max(QUANTITY_MAX_HUNDREDTHS);
const quantityUnitSchema = z.enum(QUANTITY_UNITS);
/** 025: the précision, trimmed and never blank; stored up to the item text cap (plan D10). */
const quantityNoteSchema = z.string().trim().min(1).max(ITEM_TEXT_MAX_LENGTH);

const itemShape = {
  id: z.uuid(),
  type: z.enum(ITEM_TYPES),
  title: z.string().trim().min(1).max(ITEM_TITLE_MAX_LENGTH),
  createdAt: timestamp,
  status: z.string().nullable(),
  recommendedBy: text,
  rating: z.number().int().min(1).max(5).nullable(),
  notes: text,
  quantity: text,
  checked: z.boolean(),
  ingredients: z
    .array(z.strictObject({ quantity: z.string(), name: z.string() }))
    .refine(withinTextBudget, TEXT_LIST_TOO_LONG)
    .nullable(),
  steps: z.array(z.string()).refine(withinTextBudget, TEXT_LIST_TOO_LONG).nullable(),
  deletedAt: timestamp.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
  tags: z
    .union([z.array(z.string()), z.null()])
    .transform((value) => {
      if (!Array.isArray(value) || value.length === 0) return null;
      const trimmed = value.map((tag) => tag.trim()).filter((tag) => tag.length > 0);
      return trimmed.length === 0 ? null : trimmed;
    })
    .refine(withinTextBudget, TEXT_LIST_TOO_LONG),
  ...bookItemShapeFields,
  ...movieItemShapeFields,
  artist: text,
  album: text,
  musicBrainzArtistId: text,
  musicBrainzRecordingId: text,
  spotifyUrl: text,
  soundcloudUrl: text,
  cookbookId: z.uuid().nullable(),
  sourcePage: z
    .union([z.string(), z.null()])
    .transform((value) => {
      if (value === null) return null;
      const trimmed = value.trim();
      if (trimmed === "") return null;
      return trimmed;
    })
    .pipe(z.union([z.null(), z.string().max(RECIPE_SOURCE_PAGE_MAX)])),
  cookedDates: cookedDatesSchema.nullable(),
  // Items stored on a device before « Je ne sais plus » existed have no key: false.
  finishDateUnknown: z.boolean().default(false),
  // Same for « Pas encore chez moi » (018): an item without the key is « chez moi ».
  notOwned: z.boolean().default(false),
  // Ideas (021); items stored before the fields existed have no key: null.
  resurfacedOn: calendarDateSchema.nullable().default(null),
  snoozedUntil: calendarDateSchema.nullable().default(null),
  // People and places (017); items stored before the fields existed have no key: null.
  recommendedByPersonId: z.uuid().nullable().default(null),
  loanedToPersonId: z.uuid().nullable().default(null),
  links: itemLinksSchema.default(null),
  // Project ideas (024); items stored before the fields existed have no key: null.
  projectId: z.uuid().nullable().default(null),
  projectRank: projectRankSchema.nullable().default(null),
  realizedOn: calendarDateSchema.nullable().default(null),
  // Shopping quantities (025); items stored before the fields existed have no key: null.
  quantityHundredths: quantityHundredthsSchema.nullable().default(null),
  quantityUnit: quantityUnitSchema.nullable().default(null),
  quantityNote: quantityNoteSchema.nullable().default(null),
};

function checkCrossType(value: Item, ctx: z.RefinementCtx, path: (f: string) => string): void {
  const allowed = FIELDS_BY_TYPE[value.type];
  for (const field of TYPE_SPECIFIC_FIELDS) {
    if (!allowed.includes(field) && (value[field] ?? null) !== null) {
      ctx.addIssue({
        code: "custom",
        path: [path(field)],
        message: `${field} must be null for type ${value.type}`,
      });
    }
  }
  if (value.type !== "shopping" && value.checked) {
    ctx.addIssue({
      code: "custom",
      path: [path("checked")],
      message: "checked must be false outside shopping",
    });
  }
  if (value.finishDateUnknown && !FINISH_DATE_UNKNOWN_TYPES.includes(value.type)) {
    ctx.addIssue({
      code: "custom",
      path: [path("finishDateUnknown")],
      message: "finishDateUnknown must be false outside books and films",
    });
  }
  if (value.notOwned && !(WISHLIST_ITEM_TYPES as readonly ItemType[]).includes(value.type)) {
    ctx.addIssue({
      code: "custom",
      path: [path("notOwned")],
      message: "notOwned must be false outside wishlist types",
    });
  }
  const hasQuantityNumber = (value.quantityHundredths ?? null) !== null;
  if (hasQuantityNumber !== ((value.quantityUnit ?? null) !== null)) {
    ctx.addIssue({
      code: "custom",
      path: [path("quantityUnit")],
      message: "quantityHundredths and quantityUnit are both set or both null",
    });
  }
  if (value.type === "idea" && (value.notes == null || !/\S/u.test(value.notes))) {
    ctx.addIssue({
      code: "custom",
      path: [path("notes")],
      message: "notes must not be blank for type idea",
    });
  }
  if (value.status !== null && !statusesFor(value.type).includes(value.status)) {
    ctx.addIssue({
      code: "custom",
      path: [path("status")],
      message: `invalid status for type ${value.type}`,
    });
  }

  refineBookItem(value, ctx, path);
  refineMovieItem(value, ctx, path);

  if (
    value.type === "music_artist" &&
    value.musicBrainzArtistId != null &&
    !isValidMusicBrainzId(value.musicBrainzArtistId)
  ) {
    ctx.addIssue({
      code: "custom",
      path: [path("musicBrainzArtistId")],
      message: "invalid MusicBrainz artist id",
    });
  }
  if (
    value.type === "music_track" &&
    value.musicBrainzRecordingId != null &&
    !isValidMusicBrainzId(value.musicBrainzRecordingId)
  ) {
    ctx.addIssue({
      code: "custom",
      path: [path("musicBrainzRecordingId")],
      message: "invalid MusicBrainz recording id",
    });
  }
  if (value.type === "music_track") {
    const artistText = value.artist?.trim() ?? "";
    if (artistText === "") {
      ctx.addIssue({
        code: "custom",
        path: [path("artist")],
        message: "artist is required for music_track",
      });
    }
  }
  for (const urlField of ["spotifyUrl", "soundcloudUrl"] as const) {
    const urlValue = value[urlField];
    if (urlValue != null && urlValue !== "" && !isValidHttpsUrl(urlValue)) {
      ctx.addIssue({
        code: "custom",
        path: [path(urlField)],
        message: `${urlField} must be a valid HTTPS URL`,
      });
    }
  }
  if (value.type === "recipe" && value.cookbookId === null && value.sourcePage !== null) {
    ctx.addIssue({
      code: "custom",
      path: [path("sourcePage")],
      message: "sourcePage requires cookbookId",
    });
  }
  if (value.type === "recipe" && value.cookedDates != null) {
    for (const entry of value.cookedDates) {
      if (!isValidCookedDate(entry)) {
        ctx.addIssue({
          code: "custom",
          path: [path("cookedDates")],
          message: `invalid cooked date: ${entry}`,
        });
      }
    }
  }
}

const itemSchema = z
  .strictObject(itemShape)
  .superRefine((value, ctx) => checkCrossType(value as Item, ctx, (f) => f));

const SNAKE: Partial<Record<keyof Item, string>> = {
  createdAt: "created_at",
  recommendedBy: "recommended_by",
  deletedAt: "deleted_at",
  fieldsUpdatedAt: "fields_updated_at",
  publicationYear: "publication_year",
  pageCount: "page_count",
  workId: "work_id",
  seriesName: "series_name",
  seriesPosition: "series_position",
  pagesRead: "pages_read",
  loanedTo: "loaned_to",
  loanedAt: "loaned_at",
  franchiseId: "franchise_id",
  franchiseName: "franchise_name",
  franchiseOrder: "franchise_order",
  watchedAt: "watched_at",
  episodeProgress: "episode_progress",
  nextEpisodeKey: "next_episode_key",
  streamingProviders: "streaming_providers",
  director: "director",
  cast: "cast",
  imdbId: "imdb_id",
  releaseYear: "release_year",
  catalogRating: "catalog_rating",
  mediaKind: "media_kind",
  musicBrainzArtistId: "music_brainz_artist_id",
  musicBrainzRecordingId: "music_brainz_recording_id",
  spotifyUrl: "spotify_url",
  soundcloudUrl: "soundcloud_url",
  cookbookId: "cookbook_id",
  sourcePage: "source_page",
  cookedDates: "cooked_dates",
  finishedOn: "finished_on",
  finishDateUnknown: "finish_date_unknown",
  notOwned: "not_owned",
  resurfacedOn: "resurfaced_on",
  snoozedUntil: "snoozed_until",
  recommendedByPersonId: "recommended_by_person_id",
  loanedToPersonId: "loaned_to_person_id",
  projectId: "project_id",
  projectRank: "project_rank",
  realizedOn: "realized_on",
  quantityHundredths: "quantity_hundredths",
  quantityUnit: "quantity_unit",
  quantityNote: "quantity_note",
};

const snakeOf = (field: string): string => SNAKE[field as keyof Item] ?? field;

/** Postgres / ItemWire column name for a domain field (library field lists use this). */
export function itemFieldWireName(field: keyof Item): string {
  return snakeOf(field);
}

export const BOOK_LIBRARY_WIRE_COLUMNS = BOOK_ITEM_FIELD_KEYS.map((field) =>
  itemFieldWireName(field),
);

export const MOVIE_LIBRARY_WIRE_COLUMNS = MOVIE_ITEM_FIELD_KEYS.map((field) =>
  itemFieldWireName(field),
);

const CAMEL = Object.fromEntries(Object.entries(SNAKE).map(([camel, snake]) => [snake, camel]));

const camelOf = (field: string): string => CAMEL[field] ?? field;

function mapKeys<T>(source: Record<string, T>, rename: (key: string) => string): Record<string, T> {
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [rename(key), value]));
}

export const itemWireSchema = z
  .strictObject({
    id: itemShape.id,
    type: itemShape.type,
    title: itemShape.title,
    created_at: itemShape.createdAt,
    author: itemShape.author,
    status: itemShape.status,
    recommended_by: itemShape.recommendedBy,
    rating: itemShape.rating,
    notes: itemShape.notes,
    quantity: itemShape.quantity,
    checked: itemShape.checked,
    ingredients: itemShape.ingredients,
    steps: itemShape.steps,
    deleted_at: itemShape.deletedAt,
    fields_updated_at: itemShape.fieldsUpdatedAt,
    isbn: itemShape.isbn.optional(),
    synopsis: itemShape.synopsis.optional(),
    genres: itemShape.genres.optional(),
    publication_year: itemShape.publicationYear.optional(),
    publisher: itemShape.publisher.optional(),
    page_count: itemShape.pageCount.optional(),
    work_id: itemShape.workId.optional(),
    tags: itemShape.tags.optional(),
    series_name: itemShape.seriesName.optional(),
    series_position: itemShape.seriesPosition.optional(),
    pages_read: itemShape.pagesRead.optional(),
    loaned_to: itemShape.loanedTo.optional(),
    loaned_at: itemShape.loanedAt.optional(),
    mood: itemShape.mood.optional(),
    pace: itemShape.pace.optional(),
    franchise_id: itemShape.franchiseId.optional(),
    franchise_name: itemShape.franchiseName.optional(),
    franchise_order: itemShape.franchiseOrder.optional(),
    watched_at: itemShape.watchedAt.optional(),
    episode_progress: itemShape.episodeProgress.optional(),
    next_episode_key: itemShape.nextEpisodeKey.optional(),
    streaming_providers: itemShape.streamingProviders.optional(),
    director: itemShape.director.optional(),
    cast: itemShape.cast.optional(),
    imdb_id: itemShape.imdbId.optional(),
    release_year: itemShape.releaseYear.optional(),
    catalog_rating: itemShape.catalogRating.optional(),
    media_kind: itemShape.mediaKind.optional(),
    artist: itemShape.artist.optional(),
    album: itemShape.album.optional(),
    music_brainz_artist_id: itemShape.musicBrainzArtistId.optional(),
    music_brainz_recording_id: itemShape.musicBrainzRecordingId.optional(),
    spotify_url: itemShape.spotifyUrl.optional(),
    soundcloud_url: itemShape.soundcloudUrl.optional(),
    cookbook_id: itemShape.cookbookId.optional(),
    source_page: itemShape.sourcePage.optional(),
    cooked_dates: itemShape.cookedDates.optional(),
    // Without the domain defaults: a row from an older client keeps the keys absent.
    finished_on: finishedOnSchema.optional(),
    finish_date_unknown: z.boolean().optional(),
    not_owned: z.boolean().optional(),
    resurfaced_on: calendarDateSchema.nullable().optional(),
    snoozed_until: calendarDateSchema.nullable().optional(),
    // 017: optional, and left out by the server while null (research R11).
    recommended_by_person_id: z.uuid().nullable().optional(),
    loaned_to_person_id: z.uuid().nullable().optional(),
    links: itemLinksSchema.optional(),
    // 024: optional, and left out by both sides while null (an older tab keeps reading ideas).
    project_id: z.uuid().nullable().optional(),
    project_rank: projectRankSchema.nullable().optional(),
    realized_on: calendarDateSchema.nullable().optional(),
    // 025: the same for a shopping line's structured quantity.
    quantity_hundredths: quantityHundredthsSchema.nullable().optional(),
    quantity_unit: quantityUnitSchema.nullable().optional(),
    quantity_note: quantityNoteSchema.nullable().optional(),
    server_updated_at: timestamp.nullable(),
  })
  .superRefine((wire, ctx) =>
    checkCrossType(
      {
        ...coalesceCatalogWireFields(wire),
        createdAt: wire.created_at,
        recommendedBy: wire.recommended_by,
        deletedAt: wire.deleted_at,
        fieldsUpdatedAt: wire.fields_updated_at,
      } as Item,
      ctx,
      snakeOf,
    ),
  );

export type ItemWire = z.infer<typeof itemWireSchema>;

export type NewItemInput = {
  id: string;
  type: ItemType;
  title: string;
  createdAt: string;
} & Partial<
  Pick<
    Item,
    | "author"
    | "status"
    | "recommendedBy"
    | "rating"
    | "notes"
    | "quantity"
    | "checked"
    | "ingredients"
    | "steps"
    | "isbn"
    | "synopsis"
    | "genres"
    | "publicationYear"
    | "publisher"
    | "pageCount"
    | "workId"
    | "tags"
    | "seriesName"
    | "seriesPosition"
    | "pagesRead"
    | "loanedTo"
    | "loanedAt"
    | "mood"
    | "pace"
    | "franchiseId"
    | "franchiseName"
    | "franchiseOrder"
    | "watchedAt"
    | "episodeProgress"
    | "nextEpisodeKey"
    | "streamingProviders"
    | "director"
    | "cast"
    | "imdbId"
    | "synopsis"
    | "releaseYear"
    | "catalogRating"
    | "mediaKind"
    | "artist"
    | "album"
    | "musicBrainzArtistId"
    | "musicBrainzRecordingId"
    | "spotifyUrl"
    | "soundcloudUrl"
    | "cookbookId"
    | "sourcePage"
    | "cookedDates"
    | "finishedOn"
    | "finishDateUnknown"
    | "notOwned"
    | "resurfacedOn"
    | "snoozedUntil"
    | "recommendedByPersonId"
    | "loanedToPersonId"
    | "links"
    | "projectId"
    | "projectRank"
    | "realizedOn"
    | "quantityHundredths"
    | "quantityUnit"
    | "quantityNote"
  >
>;

export type ItemPatch = Partial<Omit<Item, "id" | "type" | "createdAt">>;

/**
 * Which cap a set of item fields exceeds, for a French form message before the write (the
 * schemas reject the same values): "title" over 500 characters, "text" for any free text or
 * list of texts over 50 000.
 */
export function itemLengthIssue(fields: Partial<Item>): "title" | "text" | null {
  if (typeof fields.title === "string" && fields.title.trim().length > ITEM_TITLE_MAX_LENGTH) {
    return "title";
  }
  for (const [field, value] of Object.entries(fields)) {
    if (field === "title") continue;
    if (typeof value === "string" && value.length > ITEM_TEXT_MAX_LENGTH) return "text";
    if (
      Array.isArray(value) &&
      value.every((entry) => typeof entry === "string" || field === "ingredients") &&
      textListLength(value as Parameters<typeof textListLength>[0]) > ITEM_TEXT_MAX_LENGTH
    ) {
      return "text";
    }
  }
  return null;
}

export function newItem(input: NewItemInput): Item {
  const candidate: Item = {
    id: input.id,
    type: input.type,
    title: input.title,
    createdAt: input.createdAt,
    author: input.author ?? null,
    status: input.status ?? defaultStatus(input.type),
    recommendedBy: input.recommendedBy ?? null,
    rating: input.rating ?? null,
    notes: input.notes ?? null,
    quantity: input.quantity ?? null,
    checked: input.checked ?? false,
    ingredients: input.ingredients ?? null,
    steps: input.steps ?? null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    isbn: input.isbn ?? null,
    synopsis: input.synopsis ?? null,
    genres: input.genres ?? null,
    publicationYear: input.publicationYear ?? null,
    publisher: input.publisher ?? null,
    pageCount: input.pageCount ?? null,
    workId: input.workId ?? null,
    tags: input.tags ?? null,
    seriesName: input.seriesName ?? null,
    seriesPosition: input.seriesPosition ?? null,
    pagesRead: input.pagesRead ?? null,
    loanedTo: input.loanedTo ?? null,
    loanedAt: input.loanedAt ?? null,
    mood: input.mood ?? null,
    pace: input.pace ?? null,
    franchiseId: input.franchiseId ?? null,
    franchiseName: input.franchiseName ?? null,
    franchiseOrder: input.franchiseOrder ?? null,
    watchedAt: input.watchedAt ?? null,
    episodeProgress: input.episodeProgress ?? null,
    nextEpisodeKey: input.nextEpisodeKey ?? null,
    streamingProviders: input.streamingProviders ?? null,
    director: input.director ?? null,
    cast: input.cast ?? null,
    imdbId: input.imdbId ?? null,
    releaseYear: input.releaseYear ?? null,
    catalogRating: input.catalogRating ?? null,
    mediaKind: input.mediaKind ?? null,
    artist: input.artist ?? null,
    album: input.album ?? null,
    musicBrainzArtistId: input.musicBrainzArtistId ?? null,
    musicBrainzRecordingId: input.musicBrainzRecordingId ?? null,
    spotifyUrl: input.spotifyUrl ?? null,
    soundcloudUrl: input.soundcloudUrl ?? null,
    cookbookId: input.cookbookId ?? null,
    sourcePage: input.sourcePage ?? null,
    cookedDates: input.cookedDates ?? null,
    finishedOn: input.finishedOn ?? null,
    finishDateUnknown: input.finishDateUnknown ?? false,
    notOwned: input.notOwned ?? false,
    resurfacedOn: input.resurfacedOn ?? null,
    snoozedUntil: input.snoozedUntil ?? null,
    recommendedByPersonId: input.recommendedByPersonId ?? null,
    loanedToPersonId: input.loanedToPersonId ?? null,
    links: input.links ?? null,
    projectId: input.projectId ?? null,
    projectRank: input.projectRank ?? null,
    realizedOn: input.realizedOn ?? null,
    quantityHundredths: input.quantityHundredths ?? null,
    quantityUnit: input.quantityUnit ?? null,
    quantityNote: input.quantityNote ?? null,
  };
  return itemSchema.parse(candidate) as Item;
}

export function updateItem(item: Item, patch: ItemPatch): Item {
  const immutable = ["id", "type", "createdAt"] as const;
  for (const key of immutable) {
    const value = (patch as Record<string, unknown>)[key];
    if (value !== undefined && value !== item[key]) {
      throw new Error(`${key} is immutable`);
    }
  }
  const defined = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  );
  const fieldsUpdatedAt = { ...item.fieldsUpdatedAt, ...patch.fieldsUpdatedAt };
  return itemSchema.parse({ ...item, ...defined, fieldsUpdatedAt }) as Item;
}

/**
 * 017's keys are left out of the wire while null, on both sides (research R11): a tab on the
 * previous bundle, whose item schema is strict, keeps reading every item that has no people.
 */
/**
 * A row stored on the device by a version before 017 lacks the people fields: they read as null
 * (« nobody yet »), like any row the server sends without them.
 */
export function withPeopleFieldDefaults(item: Item): Item {
  if (
    item.recommendedByPersonId !== undefined &&
    item.loanedToPersonId !== undefined &&
    item.links !== undefined
  ) {
    return item;
  }
  return {
    ...item,
    recommendedByPersonId: item.recommendedByPersonId ?? null,
    loanedToPersonId: item.loanedToPersonId ?? null,
    links: item.links ?? null,
  };
}

/**
 * A row stored on the device by a version before 024 lacks the project idea fields: they read as
 * null (a free idea, never realized on a known day), like a row the server sends without them.
 */
export function withProjectIdeaDefaults(item: Item): Item {
  if (
    item.projectId !== undefined &&
    item.projectRank !== undefined &&
    item.realizedOn !== undefined
  ) {
    return item;
  }
  return {
    ...item,
    projectId: item.projectId ?? null,
    projectRank: item.projectRank ?? null,
    realizedOn: item.realizedOn ?? null,
  };
}

/**
 * A row stored on the device by a version before 025 lacks the structured quantity: it reads as
 * null, and `shoppingQuantityOf` reads the line from its pre-025 text (plan D5, D6).
 */
export function withShoppingQuantityDefaults(item: Item): Item {
  if (
    item.quantityHundredths !== undefined &&
    item.quantityUnit !== undefined &&
    item.quantityNote !== undefined
  ) {
    return item;
  }
  return {
    ...item,
    quantityHundredths: item.quantityHundredths ?? null,
    quantityUnit: item.quantityUnit ?? null,
    quantityNote: item.quantityNote ?? null,
  };
}

/**
 * Every default a row stored by an older version needs (017's people, 024's project ideas, 025's
 * shopping quantities).
 */
export function withStoredItemDefaults(item: Item): Item {
  return withShoppingQuantityDefaults(withProjectIdeaDefaults(withPeopleFieldDefaults(item)));
}

/** The local calendar day of an HLC stamp's wall clock, or null when the stamp is malformed. */
function stampDay(stamp: string | undefined): string | null {
  if (stamp === undefined) return null;
  try {
    return localCalendarDate(parseHlc(stamp).wallMs);
  } catch {
    return null;
  }
}

/** True when stamp `a` is at least as late as `b` (a missing or malformed stamp counts as late). */
function notOlder(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return true;
  try {
    return compareHlc(a, b) >= 0;
  } catch {
    return true;
  }
}

/**
 * 024: the day a realized idea counts on. `realizedOn` when set and written with the status (the
 * one-stamp rule); otherwise, for an idea an older tab realized, the local day of its `status`
 * stamp (and, without any stamp, of its creation). Ideas that are not realized have none.
 */
export function effectiveRealizedOn(item: Item): string | null {
  if (item.type !== "idea" || item.status !== "realized") return null;
  const statusStamp = item.fieldsUpdatedAt.status;
  const realizedOn = item.realizedOn ?? null;
  if (realizedOn !== null && notOlder(item.fieldsUpdatedAt.realizedOn, statusStamp)) {
    return realizedOn;
  }
  const created = Date.parse(item.createdAt);
  return (
    stampDay(statusStamp) ??
    realizedOn ??
    (Number.isNaN(created) ? item.createdAt.slice(0, 10) : localCalendarDate(created))
  );
}

const OMITTED_WHILE_NULL = [
  "recommended_by_person_id",
  "loaned_to_person_id",
  "links",
  "project_id",
  "project_rank",
  "realized_on",
  "quantity_hundredths",
  "quantity_unit",
  "quantity_note",
] as const;

export function itemToWire(item: Item, serverUpdatedAt: string | null = null): ItemWire {
  const { fieldsUpdatedAt, ...rest } = item;
  const wire: Record<string, unknown> = {
    ...(mapKeys(rest, snakeOf) as Omit<ItemWire, "fields_updated_at" | "server_updated_at">),
    fields_updated_at: mapKeys(fieldsUpdatedAt, snakeOf),
    server_updated_at: serverUpdatedAt,
  };
  for (const key of OMITTED_WHILE_NULL) {
    if (wire[key] === null || wire[key] === undefined) delete wire[key];
  }
  return wire as ItemWire;
}

function coalesceCatalogWireFields(
  wire: Omit<ItemWire, "fields_updated_at" | "server_updated_at">,
): Record<string, unknown> {
  return {
    ...mapKeys(restWithoutCatalog(wire), camelOf),
    isbn: wire.isbn ?? null,
    synopsis: wire.synopsis ?? null,
    genres: wire.genres ?? null,
    publicationYear: wire.publication_year ?? null,
    publisher: wire.publisher ?? null,
    pageCount: wire.page_count ?? null,
    workId: wire.work_id ?? null,
    tags: wire.tags ?? null,
    seriesName: wire.series_name ?? null,
    seriesPosition: wire.series_position ?? null,
    pagesRead: wire.pages_read ?? null,
    loanedTo: wire.loaned_to ?? null,
    loanedAt: wire.loaned_at ?? null,
    mood: wire.mood ?? null,
    pace: wire.pace ?? null,
    franchiseId: wire.franchise_id ?? null,
    franchiseName: wire.franchise_name ?? null,
    franchiseOrder: wire.franchise_order ?? null,
    watchedAt: wire.watched_at ?? null,
    episodeProgress: wire.episode_progress ?? null,
    nextEpisodeKey: wire.next_episode_key ?? null,
    streamingProviders: wire.streaming_providers ?? null,
    director: wire.director ?? null,
    cast: wire.cast ?? null,
    imdbId: wire.imdb_id ?? null,
    releaseYear: wire.release_year ?? null,
    catalogRating: wire.catalog_rating ?? null,
    mediaKind: wire.media_kind ?? null,
    artist: wire.artist ?? null,
    album: wire.album ?? null,
    musicBrainzArtistId: wire.music_brainz_artist_id ?? null,
    musicBrainzRecordingId: wire.music_brainz_recording_id ?? null,
    spotifyUrl: wire.spotify_url ?? null,
    soundcloudUrl: wire.soundcloud_url ?? null,
    cookbookId: wire.cookbook_id ?? null,
    sourcePage: wire.source_page ?? null,
    cookedDates: wire.cooked_dates ?? null,
    finishedOn: wire.finished_on ?? null,
    finishDateUnknown: wire.finish_date_unknown ?? false,
    notOwned: wire.not_owned ?? false,
    resurfacedOn: wire.resurfaced_on ?? null,
    snoozedUntil: wire.snoozed_until ?? null,
    recommendedByPersonId: wire.recommended_by_person_id ?? null,
    loanedToPersonId: wire.loaned_to_person_id ?? null,
    links: wire.links ?? null,
    projectId: wire.project_id ?? null,
    projectRank: wire.project_rank ?? null,
    realizedOn: wire.realized_on ?? null,
    quantityHundredths: wire.quantity_hundredths ?? null,
    quantityUnit: wire.quantity_unit ?? null,
    quantityNote: wire.quantity_note ?? null,
  };
}

function restWithoutCatalog(
  wire: Omit<ItemWire, "fields_updated_at" | "server_updated_at">,
): Record<string, unknown> {
  const {
    isbn,
    synopsis,
    genres,
    publication_year,
    publisher,
    page_count,
    work_id,
    tags,
    series_name,
    series_position,
    pages_read,
    loaned_to,
    loaned_at,
    mood,
    pace,
    franchise_id,
    franchise_name,
    franchise_order,
    watched_at,
    episode_progress,
    next_episode_key,
    streaming_providers,
    director,
    cast,
    imdb_id,
    release_year,
    catalog_rating,
    media_kind,
    artist,
    album,
    music_brainz_artist_id,
    music_brainz_recording_id,
    spotify_url,
    soundcloud_url,
    finished_on,
    finish_date_unknown,
    not_owned,
    resurfaced_on,
    snoozed_until,
    recommended_by_person_id,
    loaned_to_person_id,
    links,
    project_id,
    project_rank,
    realized_on,
    quantity_hundredths,
    quantity_unit,
    quantity_note,
    ...rest
  } = wire;
  return rest as Record<string, unknown>;
}

/** Every field an item holds: a pulled row keeps these keys and drops the rest. */
const ITEM_FIELDS: ReadonlySet<string> = new Set(Object.keys(itemShape));

/**
 * Stamps that are not fields: the moment a book was read, a film watched (`read` and `watched`,
 * written by the reading and watch activity of `application/books` and `application/movies`).
 */
const ITEM_ACTIVITY_STAMPS = ["read", "watched"] as const;

const KNOWN_ITEM_STAMPS: ReadonlySet<string> = new Set([...ITEM_FIELDS, ...ITEM_ACTIVITY_STAMPS]);

/** The item keys and stamps a build knows (an older build knows fewer). */
export type StoredItemFields = { keys: ReadonlySet<string>; stamps: ReadonlySet<string> };

export const STORED_ITEM_FIELDS: StoredItemFields = {
  keys: ITEM_FIELDS,
  stamps: KNOWN_ITEM_STAMPS,
};

/** What a stored row holds beyond the fields a build knows: a newer build's keys and stamps. */
export type UnknownItemEntries = { keys: Record<string, unknown>; stamps: Record<string, string> };

/**
 * Reads a row stored on this device (025 release 1). A newer build in another tab may have
 * written keys this build does not know: they are dropped with their stamps, so the strict schema
 * of `updateItem` accepts the row. The adapter keeps them in storage (`unknownItemEntries`).
 */
export function readStoredItem(row: Item, known: StoredItemFields = STORED_ITEM_FIELDS): Item {
  return withStoredItemDefaults({
    ...(knownKeys(row as unknown as Record<string, unknown>, known.keys) as Item),
    fieldsUpdatedAt: knownFieldStamps(row.fieldsUpdatedAt ?? {}, known.stamps),
  });
}

/** The keys and stamps of stored row `row` that `known` lacks (a key holding `undefined` is none). */
export function unknownItemEntries(
  row: Item,
  known: StoredItemFields = STORED_ITEM_FIELDS,
): UnknownItemEntries {
  return {
    keys: Object.fromEntries(
      Object.entries(row).filter(([key, value]) => !known.keys.has(key) && value !== undefined),
    ),
    stamps: Object.fromEntries(
      Object.entries(row.fieldsUpdatedAt ?? {}).filter(([field]) => !known.stamps.has(field)),
    ),
  };
}

/**
 * Whether `entries` holds a value a newer build wrote: an unknown key that is stamped or not null.
 * Such a row waits for a build that knows the key to push it. An unstamped null is only that
 * build's default (nothing to send), and a stamp without its key holds no value.
 */
export function holdsUnknownChanges(entries: UnknownItemEntries): boolean {
  return Object.entries(entries.keys).some(
    ([key, value]) => value !== null || entries.stamps[key] !== undefined,
  );
}

/**
 * `item` as this build wrote it, plus the stored row's unknown keys and stamps, so a write never
 * erases what a newer build wrote. The item cannot hold those keys itself (it was read without
 * them); the stored entries go last so a default filled in on read never replaces them.
 */
export function withUnknownItemEntries(item: Item, entries: UnknownItemEntries): Item {
  if (Object.keys(entries.keys).length === 0 && Object.keys(entries.stamps).length === 0) {
    return item;
  }
  return {
    ...item,
    ...entries.keys,
    fieldsUpdatedAt: { ...item.fieldsUpdatedAt, ...entries.stamps },
  } as Item;
}

/**
 * Reads a pulled or merged row (024 release 1, as 019 R13 and 022 R17): the keys a later version
 * added (024's `project_id` on ideas) are dropped with their stamps before the strict schema, so the
 * row applies, and the next push claims no stamp for a value this device does not hold: the server
 * keeps its own. A known field with a bad value still fails. Local writes (`newItem`,
 * `updateItem`) and the server's push validation (`itemWireSchema`) stay strict.
 */
export function wireToItem(wire: ItemWire): Item {
  const { fields_updated_at, ...rest } = wire;
  delete (rest as Partial<ItemWire>).server_updated_at;
  return itemSchema.parse({
    ...knownKeys(coalesceCatalogWireFields(rest), ITEM_FIELDS),
    fieldsUpdatedAt: knownFieldStamps(mapKeys(fields_updated_at, camelOf), KNOWN_ITEM_STAMPS),
  }) as Item;
}
