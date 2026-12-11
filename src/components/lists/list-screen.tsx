"use client";

import {
  BookOpenCheck,
  Check,
  CheckCircle2,
  PackageCheck,
  Play,
  RotateCcw,
  ShoppingBasket,
  Trash2,
  Undo2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  EMPTY_LIST_FILTERS,
  activeFilterCount,
  advanceAction,
  applyListFilters,
  buildListGroups,
  defaultListTab,
  listTabsFor,
  type AdvanceLabel,
  type ListFilters,
  type ListTabId,
} from "@/application/lists/list-view";
import { BookRecommendations } from "@/components/books/book-recommendations";
import { ItemDetailPanel } from "@/components/items/ItemDetailPanel";
import { FiltersSheet } from "@/components/lists/filters-sheet";
import { ListBulk } from "@/components/lists/list-bulk";
import { ListEmptyState } from "@/components/lists/ListEmptyState";
import { WishlistShareCard } from "@/components/wishlist/share-card";
import { ListGroups } from "@/components/lists/list-groups";
import { ListHeader } from "@/components/lists/list-header";
import { readRememberedTab, rememberTab } from "@/components/lists/list-tab-storage";
import { ListTabs } from "@/components/lists/list-tabs";
import { ListTools } from "@/components/lists/list-tools";
import { RowActionsSheet } from "@/components/lists/row-actions-sheet";
import { useListItems } from "@/components/lists/use-list-items";
import { useListRowActions } from "@/components/lists/use-list-row-actions";
import { MovieRecommendations } from "@/components/movies/movie-recommendations";
import { BookMovieRow } from "@/components/rows/BookMovieRow";
import { GenericRow } from "@/components/rows/GenericRow";
import { IdeaRow } from "@/components/rows/IdeaRow";
import type { RowBehavior, RowSwipeAction } from "@/components/rows/ListRow";
import { MusicArtistRow } from "@/components/rows/MusicArtistRow";
import { rowCoverSrc } from "@/components/rows/row-cover";
import { localTodayKey } from "@/components/rows/row-parts";
import { ShoppingRow } from "@/components/rows/ShoppingRow";
import { useIsMobile } from "@/components/use-is-mobile";
import type { Item, ItemType } from "@/domain/item";
import { filterItemsForListLocalSearch } from "@/domain/list-local-search";
import { t, type MessageKey } from "@/i18n";

const SWIPE_LABEL: Record<AdvanceLabel, MessageKey> = {
  start: "list.swipe.start",
  resume: "list.swipe.resume",
  finish: "list.swipe.finish",
  watched: "list.swipe.watched",
  listened: "list.swipe.listened",
  check: "list.swipe.check",
  uncheck: "list.swipe.uncheck",
  gotIt: "books.wishlist.gotIt",
  realize: "list.swipe.realize",
  reopen: "list.swipe.reopen",
};

const ICON = "size-5";

function swipeIcon(label: AdvanceLabel): ReactNode {
  switch (label) {
    case "start":
    case "resume":
      return <Play aria-hidden className={ICON} strokeWidth={1.75} />;
    case "finish":
      return <BookOpenCheck aria-hidden className={ICON} strokeWidth={1.75} />;
    case "check":
      return <ShoppingBasket aria-hidden className={ICON} strokeWidth={1.75} />;
    case "uncheck":
      return <Undo2 aria-hidden className={ICON} strokeWidth={1.75} />;
    case "gotIt":
      return <PackageCheck aria-hidden className={ICON} strokeWidth={1.75} />;
    case "realize":
      return <CheckCircle2 aria-hidden className={ICON} strokeWidth={1.75} />;
    case "reopen":
      return <RotateCcw aria-hidden className={ICON} strokeWidth={1.75} />;
    default:
      return <Check aria-hidden className={ICON} strokeWidth={1.75} />;
  }
}

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris";
  } catch {
    return "Europe/Paris";
  }
}

export type ListScreenProps = {
  itemType: ItemType;
};

/**
 * Calm list (016 US4): title and count, status tabs, one row of tools, then compact rows
 * grouped by the tab. Every typed list (livres, films et séries, artistes, morceaux, recettes,
 * courses) renders through this screen. Mount it with `key={itemType}` so state never leaks
 * from one list to another.
 */
export function ListScreen({ itemType }: ListScreenProps) {
  const router = useRouter();
  const isMobile = useIsMobile();
  const desktopSplit = !isMobile;
  const { items, loaded, refresh, patchItem, dropItems } = useListItems(itemType);
  const actions = useListRowActions({ patchItem, dropItems });
  const hasTabs = listTabsFor(itemType).length > 0;

  const [tab, setTab] = useState<ListTabId | null>(null);
  const [filters, setFilters] = useState<ListFilters>(EMPTY_LIST_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [panelId, setPanelId] = useState<string | null>(null);
  const [actionItem, setActionItem] = useState<Item | null>(null);
  const [todayKey] = useState(() => localTodayKey());
  const [timeZone] = useState(deviceTimeZone);

  // Tab picked for the user (nothing remembered yet) while the list was still empty, e.g. on a
  // fresh device before the first sync: re-picked once when the first items arrive.
  const [pickedWhileEmpty, setPickedWhileEmpty] = useState(false);

  // First load: the tab remembered on this device, else the first tab with items.
  useEffect(() => {
    if (!loaded || !hasTabs) return;
    if (tab === null) {
      const remembered = readRememberedTab(itemType);
      setTab(defaultListTab(itemType, items, remembered));
      setPickedWhileEmpty(items.length === 0 && remembered === null);
    } else if (pickedWhileEmpty && items.length > 0) {
      setTab(defaultListTab(itemType, items, null));
      setPickedWhileEmpty(false);
    }
  }, [hasTabs, itemType, items, loaded, pickedWhileEmpty, tab]);

  const selectTab = useCallback(
    (next: ListTabId) => {
      setTab(next);
      setPickedWhileEmpty(false);
      rememberTab(itemType, next);
    },
    [itemType],
  );

  const visibleItems = useMemo(
    () => filterItemsForListLocalSearch(applyListFilters(itemType, items, filters), query),
    [filters, itemType, items, query],
  );
  const groups = useMemo(
    () => buildListGroups(itemType, tab, visibleItems, filters.sort),
    [filters.sort, itemType, tab, visibleItems],
  );
  const filterCount = activeFilterCount(filters);
  const ready = loaded && (!hasTabs || tab !== null);

  const exitSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  const toggleSelected = useCallback((id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const swipeRightFor = (item: Item): RowSwipeAction | null => {
    const advance = advanceAction(item, tab);
    if (advance === null) return null;
    return {
      label: t(SWIPE_LABEL[advance.label]),
      icon: swipeIcon(advance.label),
      onCommit: () => {
        switch (advance.kind) {
          case "status":
            return actions.changeStatus(item, advance.to);
          case "check":
            return actions.setChecked(item, advance.checked, true);
          case "notOwned":
            return actions.setNotOwned(item, advance.value);
        }
      },
    };
  };

  const behaviorFor = (item: Item, as: "li" | "div" = "li"): RowBehavior => ({
    as,
    onOpen: desktopSplit ? setPanelId : undefined,
    highlighted: desktopSplit && panelId === item.id,
    selection: selectionMode
      ? { selected: selectedIds.has(item.id), onToggle: () => toggleSelected(item.id) }
      : null,
    swipeRight: swipeRightFor(item),
    swipeLeft: {
      label: t("action.delete"),
      icon: <Trash2 aria-hidden className={ICON} strokeWidth={1.75} />,
      onCommit: () => void actions.remove([item]),
    },
    onActions: () => setActionItem(item),
  });

  const renderRow = (item: Item, as: "li" | "div" = "li"): ReactNode => {
    const behavior = behaviorFor(item, as);
    const common = { tab, todayKey, timeZone, behavior, coverSrc: rowCoverSrc(item) };
    switch (item.type) {
      case "shopping":
        return (
          <ShoppingRow
            key={item.id}
            item={item as Item & { type: "shopping" }}
            behavior={behavior}
            onCheckedChange={(checked) => actions.setChecked(item, checked, false)}
          />
        );
      case "book":
      case "movie":
        return (
          <BookMovieRow
            key={item.id}
            item={item as Item & { type: "book" | "movie" }}
            {...common}
          />
        );
      case "idea":
        return (
          <IdeaRow
            key={item.id}
            item={item as Item & { type: "idea" }}
            tab={tab}
            todayKey={todayKey}
            timeZone={timeZone}
            behavior={behavior}
          />
        );
      case "music_artist":
        return (
          <MusicArtistRow
            key={item.id}
            item={item as Item & { type: "music_artist" }}
            {...common}
          />
        );
      default:
        return (
          <GenericRow
            key={item.id}
            item={item as Item & { type: "recipe" | "music_track" }}
            {...common}
          />
        );
    }
  };

  const openFromRecommendation = (id: string) => {
    if (desktopSplit) setPanelId(id);
    else router.push(`/items/${id}`);
  };

  let body: ReactNode = null;
  if (ready) {
    if (items.length === 0) {
      body = <ListEmptyState itemType={itemType} />;
    } else if (groups.length === 0) {
      const narrowed = query.trim() !== "" || filterCount > 0;
      const wishlist = tab === "not_owned" && !narrowed;
      body = (
        <ListEmptyState
          itemType={itemType}
          messageKey={
            narrowed ? "list.search.empty" : wishlist ? "books.wishlist.empty" : "list.tab.empty"
          }
          showRaven={false}
          showHint={false}
          testId={wishlist ? "wishlist-empty" : undefined}
        />
      );
    } else {
      body = (
        <>
          <ListGroups
            itemType={itemType}
            groups={groups}
            renderRow={renderRow}
            onClearCart={
              selectionMode
                ? undefined
                : () => void actions.remove(items.filter((item) => item.checked))
            }
          />
          {isMobile && !selectionMode ? (
            <p className="pt-3 text-center text-xs text-sourdine">
              {t(
                itemType === "shopping"
                  ? "list.swipe.hint.shopping"
                  : tab === "not_owned"
                    ? "books.wishlist.swipeHint"
                    : hasTabs
                      ? "list.swipe.hint"
                      : "list.swipe.hint.delete",
              )}
            </p>
          ) : null}
        </>
      );
    }
  }

  // Desktop: one centred reading column; opening a row widens it into list + fiche.
  const panelOpen = desktopSplit && panelId !== null;

  return (
    <main
      className={`mx-auto w-full max-w-4xl px-4 pt-4 pb-6 ${panelOpen ? "md:max-w-6xl" : "md:max-w-3xl"}`}
    >
      <div className={panelOpen ? "md:grid md:grid-cols-2 md:items-start md:gap-6" : undefined}>
        <div className="flex min-w-0 flex-col gap-3">
          <ListHeader
            itemType={itemType}
            count={items.length}
            selectionMode={selectionMode}
            onStartSelection={() => {
              setPanelId(null);
              setSelectionMode(true);
            }}
            onEndSelection={exitSelection}
          />
          <ListTabs itemType={itemType} value={tab} onChange={selectTab} />
          <ListTools
            itemType={itemType}
            query={query}
            onQueryChange={setQuery}
            activeFilters={filterCount}
            onOpenFilters={() => setFiltersOpen(true)}
          />
          <div className="min-w-0">
            {ready && itemType === "book" && tab === "not_owned" && !selectionMode ? (
              <WishlistShareCard />
            ) : null}
            {body}
            {ready && itemType === "book" ? (
              <div className="pt-6">
                <BookRecommendations libraryBooks={items} onSelect={openFromRecommendation} />
              </div>
            ) : null}
            {ready && itemType === "movie" ? (
              <div className="pt-6">
                <MovieRecommendations libraryMovies={items} onSelect={openFromRecommendation} />
              </div>
            ) : null}
          </div>
        </div>
        {desktopSplit && panelId !== null ? (
          <aside
            className="sticky top-[calc(1rem+var(--safe-top))] min-h-[16rem] rounded-card border border-trait bg-carte"
            aria-label={t("item.detailPanel")}
          >
            <ItemDetailPanel
              itemId={panelId}
              onUpdated={refresh}
              onDeleted={() => setPanelId(null)}
            />
          </aside>
        ) : null}
      </div>
      <FiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        itemType={itemType}
        items={items}
        value={filters}
        onChange={setFilters}
      />
      <RowActionsSheet
        item={actionItem}
        onClose={() => setActionItem(null)}
        onStatus={actions.changeStatus}
        onCheck={(item, checked) => actions.setChecked(item, checked, true)}
        onNotOwned={(item, notOwned) => void actions.setNotOwned(item, notOwned)}
        onDelete={(item) => void actions.remove([item])}
      />
      {selectionMode ? (
        <ListBulk
          itemType={itemType}
          items={items}
          selectedIds={selectedIds}
          onDelete={(selected) => {
            void actions.remove(selected).then(exitSelection);
          }}
          onDone={exitSelection}
        />
      ) : null}
    </main>
  );
}
