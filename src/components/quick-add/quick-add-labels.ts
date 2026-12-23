import type { LucideIcon } from "lucide-react";

import type {
  AddedEntry,
  AddedShopping,
  ShoppingLabel,
} from "@/application/quick-add/quick-add-actions";
import {
  splitTrackQuery,
  trimQuery,
  type CatalogHit,
  type ManualKind,
  type QuickAddChip,
  type QuickAddSouvenirSummary,
} from "@/application/quick-add/quick-add-query";
import { previewShoppingAdd, type ShoppingAddPreview } from "@/application/shopping/shopping-add";
import { isDirectItemType } from "@/components/items/direct-types";
import { FEATURE_VISUAL, LIST_TYPE_VISUAL, type DomainId } from "@/components/list-type-visual";
import { ideaTitleFromText } from "@/domain/ideas/idea-text";
import type { Item, ItemType } from "@/domain/item";
import { shoppingQuantityOf } from "@/domain/shopping/item-quantity";
import { decimalText, type ShoppingQuantity } from "@/domain/shopping/quantity";
import type { ShoppingAddDecision } from "@/domain/shopping/shopping-add-decision";
import { formatCalendarDateFr, formatQuantityFr } from "@/i18n/format";
import { t, type MessageKey } from "@/i18n";

const CHIP_LABEL: Record<QuickAddChip, MessageKey> = {
  all: "quickAdd.chip.all",
  idea: "quickAdd.chip.idea",
  book: "quickAdd.chip.book",
  movie: "quickAdd.chip.movie",
  music: "quickAdd.chip.music",
  recipe: "quickAdd.chip.recipe",
  shopping: "quickAdd.chip.shopping",
  souvenir: "quickAdd.chip.souvenir",
};

export function chipLabel(chip: QuickAddChip): string {
  return t(CHIP_LABEL[chip]);
}

const TYPE_LABEL: Record<ItemType, MessageKey> = {
  shopping: "list.shopping",
  book: "type.book",
  movie: "type.movie",
  recipe: "type.recipe",
  music_artist: "type.music_artist",
  music_track: "type.music_track",
  idea: "type.idea",
};

function joinMeta(parts: (string | number | null | undefined)[]): string {
  return parts
    .filter((part) => part !== null && part !== undefined && String(part).trim() !== "")
    .join(" · ");
}

/** « Gaël Faye · 2024 · Grasset » and friends (ui-routes « Result row »). */
export function catalogHitText(result: CatalogHit): { title: string; meta: string } {
  switch (result.kind) {
    case "book":
      return {
        title: result.hit.title,
        meta: joinMeta([result.hit.author, result.hit.publicationYear, result.hit.publisher]),
      };
    case "movie":
      return {
        title: result.hit.title,
        meta: joinMeta([
          result.hit.releaseYear,
          t(`movies.mediaKind.${result.hit.mediaKind}` as MessageKey),
        ]),
      };
    case "music_artist":
      return {
        title: result.hit.name,
        meta: result.hit.disambiguation?.trim() || t("type.music_artist"),
      };
    case "music_track":
      return {
        title: result.hit.title,
        meta: joinMeta([result.hit.artist, result.hit.album, result.hit.releaseYear]),
      };
  }
}

export function catalogHitDomain(result: CatalogHit): DomainId {
  return result.kind === "book" ? "book" : result.kind === "movie" ? "movie" : "music";
}

/** A shopping match's quantity as the list writes it (025 FR-004), then its précision. */
function shoppingMatchMeta(item: Item): string {
  const quantity = shoppingQuantityOf(item);
  return joinMeta([formatQuantityFr(quantity), quantity.note]);
}

export function itemMatchText(item: Item): { title: string; meta: string } {
  const creator =
    item.type === "book"
      ? item.author
      : item.type === "movie"
        ? item.director
        : item.type === "music_track"
          ? item.artist
          : item.type === "shopping"
            ? shoppingMatchMeta(item)
            : null;
  // A book on the wishlist says so (018), next to the « Je l'ai » of its row.
  const wishlist = item.type === "book" && item.notOwned === true;
  return {
    title: item.title,
    meta: joinMeta([
      t(TYPE_LABEL[item.type]),
      creator,
      wishlist ? t("books.wishlist.notOwned") : null,
    ]),
  };
}

/**
 * Meta of a catalog hit that is already a library item: « Pas encore chez moi » when the book is
 * on the wishlist (018, with « Je l'ai »), else « Déjà dans ta bibliothèque ».
 */
export function existingItemMeta(item: Pick<Item, "notOwned">): string {
  return t(item.notOwned === true ? "books.wishlist.notOwned" : "quickAdd.exists");
}

/** Live-region line after « Je l'ai »: « « Veiller sur elle » est chez toi. ». */
export function gotItAnnouncement(title: string): string {
  return t("books.wishlist.gotItToast", { title });
}

export function souvenirMatchText(
  souvenir: QuickAddSouvenirSummary,
  todayKey: string,
): { title: string; meta: string } {
  return {
    title: souvenir.title,
    meta: t("quickAdd.souvenirMeta", {
      date: formatCalendarDateFr(souvenir.occurredOn, todayKey),
    }),
  };
}

export function itemTypeVisual(type: ItemType): { domain: DomainId; icon: LucideIcon } {
  const { domain, icon } = LIST_TYPE_VISUAL[type];
  return { domain, icon };
}

export function manualVisual(kind: ManualKind): { domain: DomainId; icon: LucideIcon } {
  if (kind === "souvenir") {
    return { domain: FEATURE_VISUAL.souvenirs.domain, icon: FEATURE_VISUAL.souvenirs.icon };
  }
  return itemTypeVisual(kind);
}

/** A quantity in a sentence: as the list writes it, and « 1 » at the default. */
function quantityInText(q: ShoppingQuantity): string {
  return formatQuantityFr(q) ?? decimalText(q.hundredths);
}

/** « pommes · 2 kg », or the name alone at the default (025 FR-015, FR-016). */
export function shoppingLabelText(label: ShoppingLabel): string {
  const quantity = formatQuantityFr(label.quantity);
  return quantity === null
    ? label.name
    : t("quickAdd.manual.shopping.withQuantity", { name: label.name, quantity });
}

/** What the add will do to the list, told on the row before it (025 FR-020, US3-5). */
export function shoppingAddHint(decision: ShoppingAddDecision): string | null {
  switch (decision.kind) {
    case "merge":
      return t("shopping.add.hint.merge", {
        before: quantityInText(decision.line.quantity),
        after: quantityInText(decision.next),
      });
    case "revive":
      return t("shopping.add.hint.revive");
    case "create":
      return null;
  }
}

/** The « Ajouter aux courses » row: what it understood, then the hint or where it goes. */
export function shoppingRowText(preview: ShoppingAddPreview): { title: string; meta: string } {
  return {
    title: shoppingLabelText({ name: preview.name, quantity: preview.quantity }),
    meta: shoppingAddHint(preview.decision) ?? t("quickAdd.manual.shopping"),
  };
}

/** « Lait : 3 L au total » / « Beurre : remis dans ta liste »; null after a new line. */
export function shoppingAddedMessage(entry: AddedShopping): string | null {
  switch (entry.outcome) {
    case "merged":
      return t("shopping.add.merged", { title: entry.title, total: quantityInText(entry.total) });
    case "revived":
      return t("shopping.add.revived", { title: entry.title });
    case "created":
      return null;
  }
}

/**
 * Title and meta of an « Autre » row for the current query. A course reads its quantity
 * (025): pass the sheet's `shopping` preview, else the text is read alone.
 */
export function manualRowText(
  kind: ManualKind,
  query: string,
  shopping?: ShoppingAddPreview,
): { title: string; meta: string } {
  const q = trimQuery(query);
  switch (kind) {
    case "idea":
      // An idea keeps its line breaks: the row names its first line, the title it will get.
      return {
        title: t("quickAdd.manual.idea", { query: ideaTitleFromText(query) }),
        meta: t("quickAdd.idea.hint"),
      };
    case "souvenir":
      return {
        title: t("quickAdd.manual.souvenir", { query: q }),
        meta: t("quickAdd.manual.souvenir.meta"),
      };
    case "shopping":
      return shoppingRowText(shopping ?? previewShoppingAdd({ lines: [], memory: new Map() }, q));
    case "music_track": {
      const split = splitTrackQuery(q);
      return {
        title: t("quickAdd.manual.music_track", { query: split.title }),
        meta: split.artist
          ? t("quickAdd.manual.trackBy", { artist: split.artist })
          : t("quickAdd.manual.trackNeedsArtist"),
      };
    }
    default:
      return {
        title: t(`quickAdd.manual.${kind}` as MessageKey, { query: q }),
        meta: t("quickAdd.manual.titleOnly"),
      };
  }
}

/** The « Idée » chip's save row: « Noter l'idée », with the first line as its meta (FR-005). */
export function ideaSaveRowText(text: string): { title: string; meta: string } {
  return { title: t("quickAdd.idea.save"), meta: ideaTitleFromText(text) };
}

export function addLabel(title: string): string {
  return t("quickAdd.add", { title });
}

/** Screen-reader confirmation (« Ajouté à tes livres »). */
export function addedAnnouncement(entry: AddedEntry): string {
  if (entry.target === "souvenir") return t("quickAdd.announce.souvenir");
  return t(`quickAdd.announce.${entry.itemType}` as MessageKey);
}

export function statusAnnouncement(statusLabel: string): string {
  return t("quickAdd.announce.status", { status: statusLabel });
}

/** Where « Compléter » leads: the page, or its form (`?edit=1`) for the types that still have one. */
export function completeHref(entry: AddedEntry): string {
  if (entry.target === "souvenir") return `/souvenirs/${entry.id}`;
  const page = `/items/${entry.id}`;
  return isDirectItemType(entry.itemType) ? page : `${page}?edit=1`;
}
