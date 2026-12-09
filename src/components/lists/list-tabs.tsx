"use client";

import { useEffect, useRef } from "react";
import { listTabsFor, type ListTabId } from "@/application/lists/list-view";
import { LIST_TAB_KEY } from "@/components/lists/list-config";
import { SegmentedTabList } from "@/components/ui/SegmentedTabs";
import type { ItemType } from "@/domain/item";
import { t } from "@/i18n";

export type ListTabsProps = {
  itemType: ItemType;
  value: ListTabId | null;
  onChange: (tab: ListTabId) => void;
};

/**
 * Status tabs (« En cours · À lire · Lus · Tous »). On narrow phones the bar scrolls sideways
 * and keeps the selected tab in view.
 */
export function ListTabs({ itemType, value, onChange }: ListTabsProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const tabs = listTabsFor(itemType);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    const selected = scroller.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!selected) return;
    const left = selected.offsetLeft - (scroller.clientWidth - selected.offsetWidth) / 2;
    scroller.scrollTo({ left: Math.max(0, left) });
  }, [value]);

  if (tabs.length === 0 || value === null) return null;

  return (
    <div
      ref={scrollerRef}
      className="-mx-4 overflow-x-auto px-4 [&_[role=tab]]:whitespace-nowrap [&>[role=tablist]]:w-max [&>[role=tablist]]:min-w-full"
    >
      <SegmentedTabList
        label={t("list.tabs.label")}
        value={value}
        onChange={onChange}
        options={tabs.map((tab) => ({
          value: tab.id,
          label: t(LIST_TAB_KEY[tab.id]),
          testId: `list-tab-${tab.id}`,
        }))}
      />
    </div>
  );
}
