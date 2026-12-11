import type { ListGroupId, ListTabId } from "@/application/lists/list-view";
import type { ItemStatus, ItemType } from "@/domain/item";
import type { MessageKey, PluralMessageBase } from "@/i18n";

/** Screen title of each list (« Films et séries » as in Bibliothèque). */
export const LIST_TITLE_KEY: Record<ItemType, MessageKey> = {
  book: "list.books",
  movie: "library.movies",
  music_artist: "list.musicArtists",
  music_track: "list.musicTracks",
  recipe: "list.recipes",
  shopping: "list.shopping",
  idea: "list.ideas",
};

/** Count under the title: « 27 livres ». */
export const LIST_COUNT_KEY: Record<ItemType, PluralMessageBase> = {
  book: "library.count.books",
  movie: "library.count.movies",
  music_artist: "library.count.artists",
  music_track: "library.count.tracks",
  recipe: "library.count.recipes",
  shopping: "library.count.shopping",
  idea: "library.count.ideas",
};

export const LIST_SEARCH_PLACEHOLDER_KEY: Record<ItemType, MessageKey> = {
  book: "list.search.placeholder.book",
  movie: "list.search.placeholder.movie",
  music_artist: "list.search.placeholder.music_artist",
  music_track: "list.search.placeholder.music_track",
  recipe: "list.search.placeholder.recipe",
  shopping: "list.search.placeholder.shopping",
  idea: "list.search.placeholder.idea",
};

/** « ⋯ » › Statistiques (books and films only). */
export const LIST_STATS_HREF: Partial<Record<ItemType, string>> = {
  book: "/books/insights",
  movie: "/movies/insights",
};

export const LIST_TAB_KEY: Record<ListTabId, MessageKey> = {
  reading: "list.tab.reading",
  to_read: "list.tab.to_read",
  read: "list.tab.read",
  in_progress: "list.tab.in_progress",
  to_watch: "list.tab.to_watch",
  watched: "list.tab.watched",
  to_listen: "list.tab.to_listen",
  listened: "list.tab.listened",
  not_owned: "list.tab.not_owned",
  all: "list.tab.all",
  open: "list.tab.open",
  realized: "list.tab.realized",
  archived: "list.tab.archived",
};

export function statusLabelKey(status: ItemStatus): MessageKey {
  return `status.${status}` as MessageKey;
}

/** Heading of a row group, or null for groups shown without one. */
export function groupLabelKey(type: ItemType, group: ListGroupId): MessageKey | null {
  switch (group) {
    case "active":
      return "list.group.active";
    case "paused":
      return "list.group.paused";
    case "cart":
      return "list.group.cart";
    case "recentlyDone":
      if (type === "book") return "list.group.recentlyDone.book";
      if (type === "movie") return "list.group.recentlyDone.movie";
      if (type === "idea") return "list.group.recentlyDone.idea";
      return "list.group.recentlyDone.music_track";
    default:
      return null;
  }
}
