import {
  collectLibrarySeriesNames,
  collectLibraryTags as collectBookTags,
} from "@/application/books/book-library-filters";
import {
  collectLibraryFranchiseNames,
  collectLibraryTags as collectMovieTags,
} from "@/application/movies/movie-library-filters";
import { allowedMovieStatuses } from "@/application/movies/movie-status-rules";
import {
  DEFAULT_ACTIVITY_TIMEZONE,
  fieldStampToEpochMs,
  fieldStampToLocalDateKey,
  toLocalDateKey,
} from "@/application/shared/activity-days";
import {
  datedFinishDay,
  derivedFinishDayPatch,
  finishDayOf,
} from "@/application/shared/finish-day";
import { filterItemsByDiscovery } from "@/application/shared/discovery-filters";
import {
  defaultStatus,
  type BookMood,
  type BookPace,
  type Item,
  type ItemPatch,
  type ItemStatus,
  type ItemType,
  type MediaKind,
} from "@/domain/item";
import { finishDateForStatus } from "@/domain/item-finish";
import { shoppingQuantityOf } from "@/domain/shopping/item-quantity";
import {
  DEFAULT_LIST_SORT,
  itemTypeSupportsRatingSort,
  sortItemsForList,
  type ListSort,
  type ListSortField,
} from "@/domain/list-sort";

/**
 * Calm lists (016 US4, FR-027–FR-031): which tabs a list has, how a tab groups its rows, the one
 * trailing indicator of a row, what "next status" means for a swipe, and the Filtres sheet model.
 * Pure functions; the components translate the ids returned here.
 */

// ---------------------------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------------------------

export type ListTabId =
  | "reading"
  | "to_read"
  | "read"
  | "in_progress"
  | "to_watch"
  | "watched"
  | "to_listen"
  | "listened"
  | "not_owned"
  | "all"
  // 021 Idées
  | "open"
  | "realized"
  | "archived";

export type ListTab = {
  id: ListTabId;
  /** Statuses shown in the tab; null = every status. */
  statuses: readonly ItemStatus[] | null;
  /** Extra condition on the items of the tab (« Pas chez moi »: the mention, any status). */
  filter?: (item: Item) => boolean;
};

const ALL_TAB: ListTab = { id: "all", statuses: null };

/** Stored items written before the field existed have no key: « chez moi ». */
function isNotOwned(item: Item): boolean {
  return item.notOwned === true;
}

/** « Pas chez moi » (018): books carrying « Pas encore chez moi », whatever their status. */
const NOT_OWNED_TAB: ListTab = { id: "not_owned", statuses: null, filter: isNotOwned };

const TABS: Record<ItemType, readonly ListTab[]> = {
  book: [
    { id: "reading", statuses: ["reading", "paused"] },
    { id: "to_read", statuses: ["to_read"] },
    { id: "read", statuses: ["read"] },
    NOT_OWNED_TAB,
    ALL_TAB,
  ],
  movie: [
    { id: "in_progress", statuses: ["in_progress", "paused"] },
    { id: "to_watch", statuses: ["to_watch"] },
    { id: "watched", statuses: ["watched"] },
    ALL_TAB,
  ],
  music_track: [
    { id: "to_listen", statuses: ["to_listen"] },
    { id: "listened", statuses: ["listened"] },
    ALL_TAB,
  ],
  music_artist: [],
  recipe: [],
  shopping: [],
  idea: [
    { id: "open", statuses: ["open"] },
    { id: "realized", statuses: ["realized"] },
    { id: "archived", statuses: ["archived"] },
  ],
};

/** Tabs that list finished items ("Lus", "Vus", "Écoutés"). */
const DONE_TABS: ReadonlySet<ListTabId> = new Set(["read", "watched", "listened", "realized"]);

/** Tabs that hold the "in progress" + "paused" pair. */
const IN_PROGRESS_TABS: ReadonlySet<ListTabId> = new Set(["reading", "in_progress"]);

const DONE_STATUSES: ReadonlySet<ItemStatus> = new Set(["read", "watched", "listened", "realized"]);

export function listTabsFor(type: ItemType): readonly ListTab[] {
  return TABS[type];
}

export function isListTabId(type: ItemType, value: string | null): value is ListTabId {
  return value !== null && TABS[type].some((tab) => tab.id === value);
}

export function isDoneTab(tab: ListTabId | null): boolean {
  return tab !== null && DONE_TABS.has(tab);
}

function effectiveStatus(item: Item): ItemStatus | null {
  return item.status ?? defaultStatus(item.type);
}

/** Items of `items` that belong in `tab` (every item when the list has no tabs). */
export function itemsInTab(type: ItemType, items: readonly Item[], tab: ListTabId | null): Item[] {
  const entry = TABS[type].find((candidate) => candidate.id === tab);
  const statuses = entry?.statuses ?? null;
  const filter = entry?.filter;
  return items.filter((item) => {
    if (filter !== undefined && !filter(item)) return false;
    if (statuses === null) return true;
    const status = effectiveStatus(item);
    return status !== null && statuses.includes(status);
  });
}

/**
 * Tab to open: the one remembered on this device, else the first tab with items. An empty list
 * opens on "Tous" so whatever gets added next shows up right away.
 */
export function defaultListTab(
  type: ItemType,
  items: readonly Item[],
  remembered: string | null,
): ListTabId | null {
  const tabs = TABS[type];
  if (tabs.length === 0) return null;
  // 021 FR-019: Idées always open on « Ouvertes », whatever was left open last time.
  if (type === "idea") return "open";
  if (isListTabId(type, remembered)) return remembered;
  if (items.length === 0) return "all";
  const firstWithItems = tabs.find((tab) => itemsInTab(type, items, tab.id).length > 0);
  return firstWithItems?.id ?? "all";
}

// ---------------------------------------------------------------------------------------------
// Finish dates and sorting
// ---------------------------------------------------------------------------------------------

/** Stamp recording when a track was listened to, if any. */
function listenedStamp(item: Item): string | null {
  const status = effectiveStatus(item);
  if (status === null || !DONE_STATUSES.has(status)) return null;
  return item.fieldsUpdatedAt.status ?? null;
}

/**
 * Calendar day (YYYY-MM-DD in `timeZone`) the item was finished, or null. Books and films follow
 * « Terminé quand ? » (finish-day.ts): none when finished on an unknown day.
 */
export function finishedOn(item: Item, timeZone: string): string | null {
  if (item.type === "book" || item.type === "movie") return datedFinishDay(item, timeZone);
  const stamp = listenedStamp(item);
  return stamp === null ? null : fieldStampToLocalDateKey(stamp, timeZone);
}

/** Sort key of a finished item; null (sorted last) when its finish day is unknown. */
function finishEpoch(item: Item): number | null {
  if (item.type === "book" || item.type === "movie") {
    const finish = finishDayOf(item, DEFAULT_ACTIVITY_TIMEZONE);
    return finish?.kind === "dated" ? fieldStampToEpochMs(finish.sortInstant) : null;
  }
  const stamp = listenedStamp(item);
  return stamp === null ? null : fieldStampToEpochMs(stamp);
}

function sortByFinish(items: readonly Item[], order: ListSort["order"]): Item[] {
  return [...items].sort((a, b) => {
    const ea = finishEpoch(a);
    const eb = finishEpoch(b);
    if (ea !== null && eb !== null && ea !== eb) return order === "asc" ? ea - eb : eb - ea;
    if (ea === null && eb !== null) return 1;
    if (eb === null && ea !== null) return -1;
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  });
}

/** "Date" sorts finished tabs by finish date and the others by date added. */
function sortForTab(items: readonly Item[], tab: ListTabId | null, sort: ListSort): Item[] {
  if (isDoneTab(tab) && sort.field === "date") return sortByFinish(items, sort.order);
  return sortItemsForList([...items], sort);
}

// ---------------------------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------------------------

export type ListGroupId = "active" | "paused" | "recentlyDone" | "toBuy" | "cart" | "all";

export type ListGroup = {
  id: ListGroupId;
  items: Item[];
  /** Whether the group shows its « En cours · 2 »-style heading. */
  showHeader: boolean;
};

function isDefaultSort(sort: ListSort): boolean {
  return sort.field === DEFAULT_LIST_SORT.field && sort.order === DEFAULT_LIST_SORT.order;
}

/**
 * Rows of a tab, sorted and grouped: En cours then En pause; Récemment lus (by finish date) on
 * finished tabs; for courses the items still to buy, then « Dans le panier ». Empty groups are
 * dropped.
 */
export function buildListGroups(
  type: ItemType,
  tab: ListTabId | null,
  items: readonly Item[],
  sort: ListSort,
): ListGroup[] {
  const sorted = sortForTab(itemsInTab(type, items, tab), tab, sort);
  if (sorted.length === 0) return [];

  if (type === "shopping") {
    const groups: ListGroup[] = [
      { id: "toBuy", items: sorted.filter((item) => !item.checked), showHeader: false },
      { id: "cart", items: sorted.filter((item) => item.checked), showHeader: true },
    ];
    return groups.filter((group) => group.items.length > 0);
  }

  if (tab !== null && IN_PROGRESS_TABS.has(tab)) {
    const paused = sorted.filter((item) => effectiveStatus(item) === "paused");
    const active = sorted.filter((item) => effectiveStatus(item) !== "paused");
    if (paused.length === 0) return [{ id: "active", items: active, showHeader: false }];
    const groups: ListGroup[] = [
      { id: "active", items: active, showHeader: true },
      { id: "paused", items: paused, showHeader: true },
    ];
    return groups.filter((group) => group.items.length > 0);
  }

  if (isDoneTab(tab) && isDefaultSort(sort)) {
    return [{ id: "recentlyDone", items: sorted, showHeader: true }];
  }

  return [{ id: "all", items: sorted, showHeader: false }];
}

// ---------------------------------------------------------------------------------------------
// Row content
// ---------------------------------------------------------------------------------------------

export type RowIndicator =
  | { kind: "progress"; percent: number }
  | { kind: "nextEpisode"; episode: string }
  | { kind: "loan" }
  | { kind: "stars"; value: number }
  | null;

/** The one trailing indicator of a row: progress > next episode > « Prêté » > stars. */
export function rowIndicator(item: Item): RowIndicator {
  if (item.type === "idea") return null;
  const status = effectiveStatus(item);
  const inProgress = status === "reading" || status === "in_progress" || status === "paused";

  if (
    item.type === "book" &&
    inProgress &&
    item.pagesRead !== null &&
    item.pageCount !== null &&
    item.pageCount > 0
  ) {
    const percent = Math.round((item.pagesRead / item.pageCount) * 100);
    return { kind: "progress", percent: Math.min(100, Math.max(0, percent)) };
  }

  if (item.type === "movie" && item.mediaKind === "series" && inProgress && item.nextEpisodeKey) {
    return { kind: "nextEpisode", episode: item.nextEpisodeKey };
  }

  if (item.type === "book" && (item.loanedTo || item.loanedToPersonId)) return { kind: "loan" };

  const finished = status !== null && DONE_STATUSES.has(status);
  if (item.rating !== null && (finished || item.type === "music_artist")) {
    return { kind: "stars", value: item.rating };
  }

  return null;
}

export type RowMetaPart =
  | { kind: "text"; value: string }
  | { kind: "page"; page: number }
  | { kind: "finished"; date: string }
  | { kind: "year"; year: number }
  | { kind: "series" }
  | { kind: "recommendedBy"; name: string }
  | { kind: "ingredients"; count: number }
  /** 021: « notée hier », « réalisée il y a 3 jours », « archivée le 4 nov. ». */
  | { kind: "idea"; state: "noted" | "realized" | "archived"; date: string };

function firstLine(text: string | null): string | null {
  const line = text?.split("\n")[0]?.trim();
  return line ? line : null;
}

/** When an idea was noted, or entered its end state (the state's stamp, else the day noted). */
function ideaMetaPart(item: Item, timeZone: string): RowMetaPart {
  const noted = toLocalDateKey(item.createdAt, timeZone) ?? item.createdAt.slice(0, 10);
  const status = effectiveStatus(item);
  if (status !== "realized" && status !== "archived") {
    return { kind: "idea", state: "noted", date: noted };
  }
  const stamp = item.fieldsUpdatedAt.status;
  const date = (stamp ? fieldStampToLocalDateKey(stamp, timeZone) : null) ?? noted;
  return { kind: "idea", state: status, date };
}

/** Pieces of the single meta line under a row title (joined with « · » by the row). */
export function rowMetaParts(item: Item, tab: ListTabId | null, timeZone: string): RowMetaPart[] {
  if (item.type === "idea") return [ideaMetaPart(item, timeZone)];
  const parts: RowMetaPart[] = [];
  const status = effectiveStatus(item);
  const finished = isDoneTab(tab) ? finishedOn(item, timeZone) : null;

  // « Pas chez moi »: « {auteur} · Conseillé par {nom} », either part alone when only one is known.
  if (tab === "not_owned" && item.type === "book") {
    if (item.author) parts.push({ kind: "text", value: item.author });
    if (item.recommendedBy) parts.push({ kind: "recommendedBy", name: item.recommendedBy });
    return parts;
  }

  switch (item.type) {
    case "book":
      if (item.author) parts.push({ kind: "text", value: item.author });
      if (item.pagesRead !== null && (status === "reading" || status === "paused")) {
        parts.push({ kind: "page", page: item.pagesRead });
      }
      break;
    case "movie":
      if (item.director) parts.push({ kind: "text", value: item.director });
      else if (item.mediaKind === "series") parts.push({ kind: "series" });
      if (item.releaseYear !== null) parts.push({ kind: "year", year: item.releaseYear });
      break;
    case "music_track":
      if (item.artist) parts.push({ kind: "text", value: item.artist });
      break;
    case "recipe": {
      const count = item.ingredients?.length ?? 0;
      const notes = firstLine(item.notes);
      if (count > 0) parts.push({ kind: "ingredients", count });
      else if (notes) parts.push({ kind: "text", value: notes });
      break;
    }
    case "shopping": {
      // 025 FR-023: the quantity sits at the row's right; the meta line is the précision.
      const { note } = shoppingQuantityOf(item);
      if (note) parts.push({ kind: "text", value: note });
      break;
    }
    case "music_artist":
      break;
  }

  if (finished !== null) parts.push({ kind: "finished", date: finished });
  if (parts.length === 0 && item.recommendedBy) {
    parts.push({ kind: "recommendedBy", name: item.recommendedBy });
  }
  return parts;
}

// ---------------------------------------------------------------------------------------------
// Status changes (swipe right, action sheet)
// ---------------------------------------------------------------------------------------------

/** Status a swipe right moves the item to: À lire → En cours → Lu; À voir → (En cours) → Vu… */
export function nextStatus(item: Item): ItemStatus | null {
  const status = effectiveStatus(item);
  switch (item.type) {
    case "book":
      if (status === "to_read" || status === "paused") return "reading";
      if (status === "reading") return "read";
      return null;
    case "movie": {
      const series = item.mediaKind === "series";
      if (status === "to_watch" || status === "paused") return series ? "in_progress" : "watched";
      if (status === "in_progress") return "watched";
      return null;
    }
    case "music_track":
      return status === "to_listen" ? "listened" : null;
    case "idea":
      return status === "open" ? "realized" : "open";
    default:
      return null;
  }
}

export type AdvanceLabel =
  | "start"
  | "resume"
  | "finish"
  | "watched"
  | "listened"
  | "check"
  | "uncheck"
  | "gotIt"
  | "realize"
  | "reopen";

export type AdvanceAction =
  | { kind: "status"; to: ItemStatus; label: AdvanceLabel }
  | { kind: "check"; checked: boolean; label: AdvanceLabel }
  | { kind: "notOwned"; value: boolean; label: AdvanceLabel }
  | null;

/**
 * What swiping a row to the right does, with the label shown under the finger. In « Pas chez
 * moi » it is « Je l'ai » (018): the mention is cleared, the status stays.
 */
export function advanceAction(item: Item, tab: ListTabId | null = null): AdvanceAction {
  if (tab === "not_owned" && item.type === "book" && isNotOwned(item)) {
    return { kind: "notOwned", value: false, label: "gotIt" };
  }
  if (item.type === "shopping") {
    return item.checked
      ? { kind: "check", checked: false, label: "uncheck" }
      : { kind: "check", checked: true, label: "check" };
  }
  const to = nextStatus(item);
  if (to === null) return null;
  if (item.type === "idea") {
    return { kind: "status", to, label: to === "realized" ? "realize" : "reopen" };
  }
  if (to === "reading" || to === "in_progress") {
    return { kind: "status", to, label: effectiveStatus(item) === "paused" ? "resume" : "start" };
  }
  if (to === "read") return { kind: "status", to, label: "finish" };
  if (to === "watched") return { kind: "status", to, label: "watched" };
  return { kind: "status", to, label: "listened" };
}

/** Statuses offered by the row action sheet, in reading order. */
export function statusOptionsFor(item: Item): ItemStatus[] {
  switch (item.type) {
    case "book":
      return ["to_read", "reading", "paused", "read"];
    case "movie":
      return allowedMovieStatuses(item.mediaKind);
    case "music_track":
      return ["to_listen", "listened"];
    case "idea":
      return ["open", "realized", "archived"];
    default:
      return [];
  }
}

/**
 * Patch for a status change and the patch that undoes it. Finishing a book clears its pages read
 * (they only apply while reading); Lu / Vu is dated today (« Terminé quand ? » default, changed
 * on the detail) and leaving it clears the finish date.
 */
export function statusChangePatch(
  item: Item,
  to: ItemStatus,
  todayKey: string,
): { patch: ItemPatch; undo: ItemPatch } {
  const patch: ItemPatch = { status: to };
  const undo: ItemPatch = { status: item.status };
  if (item.type === "book" && item.pagesRead !== null && to !== "reading" && to !== "paused") {
    patch.pagesRead = null;
    undo.pagesRead = item.pagesRead;
  }
  const record = patch as Record<string, unknown>;
  const previous = undo as Record<string, unknown>;
  for (const [field, value] of Object.entries(finishDateForStatus(item.type, to, todayKey))) {
    // Items stored before the finish fields existed lack them: null and false.
    const current = item[field as keyof Item] ?? (field === "finishDateUnknown" ? false : null);
    if (current === value) continue;
    record[field] = value;
    previous[field] = current;
  }
  return { patch, undo: { ...undo, ...derivedFinishDayPatch(item, to) } };
}

/**
 * « Pas encore chez moi » on or off (018) and the patch that undoes it: only the mention is
 * written, never the status, the finish date, the loan or the recommender (FR-004).
 */
export function notOwnedPatch(item: Item, value: boolean): { patch: ItemPatch; undo: ItemPatch } {
  return { patch: { notOwned: value }, undo: { notOwned: isNotOwned(item) } };
}

/** « Je l'ai »: clears the mention; « Annuler » sets it back. */
export function gotItPatch(item: Item): { patch: ItemPatch; undo: ItemPatch } {
  return notOwnedPatch(item, false);
}

// ---------------------------------------------------------------------------------------------
// Filtres sheet
// ---------------------------------------------------------------------------------------------

export type ListFilters = {
  sort: ListSort;
  mood: BookMood | null;
  pace: BookPace | null;
  /** Films et séries only. */
  mediaKind: MediaKind | null;
  /** Any of these tags. */
  tags: readonly string[];
  /** Series (books) or saga (films). */
  collection: string | null;
  /** Books currently lent. */
  loanedOnly: boolean;
  /** « Conseillé par » (017): the person who recommended the item. */
  recommenderId: string | null;
};

export const EMPTY_LIST_FILTERS: ListFilters = {
  sort: DEFAULT_LIST_SORT,
  mood: null,
  pace: null,
  mediaKind: null,
  tags: [],
  collection: null,
  loanedOnly: false,
  recommenderId: null,
};

/** Number shown on the button (« Filtres · 2 »): each active choice, a non-default sort included. */
export function activeFilterCount(filters: ListFilters): number {
  return (
    (isDefaultSort(filters.sort) ? 0 : 1) +
    (filters.mood !== null ? 1 : 0) +
    (filters.pace !== null ? 1 : 0) +
    (filters.mediaKind !== null ? 1 : 0) +
    filters.tags.length +
    (filters.collection !== null ? 1 : 0) +
    (filters.loanedOnly ? 1 : 0) +
    (filters.recommenderId != null ? 1 : 0)
  );
}

/** Applies the Filtres sheet choices that make sense for `type` (sorting happens per tab). */
export function applyListFilters(
  type: ItemType,
  items: readonly Item[],
  filters: ListFilters,
): Item[] {
  if (type !== "book" && type !== "movie") return [...items];
  let result = filterItemsByDiscovery(
    items,
    {
      mood: filters.mood,
      pace: filters.pace,
      tags: filters.tags,
      mediaKind: type === "movie" ? filters.mediaKind : null,
    },
    type,
  );
  const collection = filters.collection;
  if (collection !== null) {
    result = result.filter((item) =>
      type === "book" ? item.seriesName === collection : item.franchiseName === collection,
    );
  }
  if (type === "book" && filters.loanedOnly) {
    result = result.filter((item) => item.loanedTo !== null || item.loanedToPersonId != null);
  }
  const recommender = filters.recommenderId ?? null;
  if (recommender !== null) {
    result = result.filter((item) => item.recommendedByPersonId === recommender);
  }
  return result;
}

export type FilterOptions = {
  sortFields: ListSortField[];
  /** Ambiance and rythme. */
  discovery: boolean;
  mediaKind: boolean;
  tags: string[];
  collections: string[];
  loans: boolean;
  /** People who recommended at least one item of the list (017, « Conseillé par »). */
  recommenders: string[];
};

/** Sections of the Filtres sheet for a list, with the tags and series/sagas found in it. */
export function filterOptionsFor(type: ItemType, items: readonly Item[]): FilterOptions {
  const sortFields: ListSortField[] = itemTypeSupportsRatingSort(type)
    ? ["date", "rating"]
    : ["date"];
  return {
    sortFields,
    discovery: type === "book" || type === "movie",
    mediaKind: type === "movie",
    tags:
      type === "book" ? collectBookTags(items) : type === "movie" ? collectMovieTags(items) : [],
    collections:
      type === "book"
        ? collectLibrarySeriesNames(items)
        : type === "movie"
          ? collectLibraryFranchiseNames(items)
          : [],
    loans: type === "book",
    recommenders:
      type === "book" || type === "movie"
        ? [
            ...new Set(
              items.flatMap((item) =>
                item.type === type && item.deletedAt === null && item.recommendedByPersonId
                  ? [item.recommendedByPersonId]
                  : [],
              ),
            ),
          ]
        : [],
  };
}
