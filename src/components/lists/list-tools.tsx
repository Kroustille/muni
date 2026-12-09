"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { LIST_SEARCH_PLACEHOLDER_KEY } from "@/components/lists/list-config";
import { buttonClasses } from "@/components/ui/button-styles";
import type { ItemType } from "@/domain/item";
import { t } from "@/i18n";

export type ListToolsProps = {
  itemType: ItemType;
  query: string;
  onQueryChange: (query: string) => void;
  activeFilters: number;
  onOpenFilters: () => void;
};

/** The one row of tools above the list: local search and « Filtres » (« Filtres · 2 »). */
export function ListTools({
  itemType,
  query,
  onQueryChange,
  activeFilters,
  onOpenFilters,
}: ListToolsProps) {
  const active = activeFilters > 0;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
      <label className="relative block">
        <span className="sr-only">{t("list.search.label")}</span>
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-sourdine"
          strokeWidth={1.75}
        />
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t(LIST_SEARCH_PLACEHOLDER_KEY[itemType])}
          autoComplete="off"
          enterKeyHint="search"
          className="min-h-11 w-full rounded-control border border-controle bg-carte pr-3 pl-10 text-base text-encre placeholder:text-sm placeholder:text-sourdine focus-visible:border-plume"
        />
      </label>
      <button
        type="button"
        data-testid="list-filters"
        aria-haspopup="dialog"
        onClick={onOpenFilters}
        className={buttonClasses({
          variant: "secondary",
          size: "sm",
          className: active ? "border-plume bg-plume-pale text-plume" : "",
        })}
      >
        <SlidersHorizontal aria-hidden className="size-4" strokeWidth={1.75} />
        {active
          ? t("list.filters.count").replace("{count}", String(activeFilters))
          : t("list.filters")}
      </button>
    </div>
  );
}
