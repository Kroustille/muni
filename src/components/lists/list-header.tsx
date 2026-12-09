"use client";

import { ChartColumn, Ellipsis, ListChecks, Search } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ListQuickAddButton } from "@/components/quick-add/list-quick-add-button";
import { LIST_COUNT_KEY, LIST_STATS_HREF, LIST_TITLE_KEY } from "@/components/lists/list-config";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import type { ItemType } from "@/domain/item";
import { t, tPlural } from "@/i18n";

export type ListHeaderProps = {
  itemType: ItemType;
  /** Items in the list, before tabs, filters and search. */
  count: number;
  selectionMode: boolean;
  onStartSelection: () => void;
  onEndSelection: () => void;
  /** Opens the list's catalog search; omitted for lists without a catalog. */
  onOpenCatalog?: () => void;
};

const MENU_ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left font-semibold text-encre transition-colors duration-150 hover:bg-brume";

function MenuIcon({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden className="inline-flex text-sourdine">
      {children}
    </span>
  );
}

/**
 * List title with its count, « Ajouter » and the « ⋯ » menu (Sélectionner, Statistiques,
 * catalog search). While selecting, the menu gives way to « Terminer ».
 */
export function ListHeader({
  itemType,
  count,
  selectionMode,
  onStartSelection,
  onEndSelection,
  onOpenCatalog,
}: ListHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const title = t(LIST_TITLE_KEY[itemType]);
  const statsHref = LIST_STATS_HREF[itemType];

  return (
    <header className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <h1 className="truncate">{title}</h1>
        <p className="text-[0.8125rem] leading-snug font-medium text-sourdine" data-testid="list-count">
          {tPlural(LIST_COUNT_KEY[itemType], count)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {selectionMode ? (
          <Button variant="quiet" onClick={onEndSelection}>
            {t("list.selection.done")}
          </Button>
        ) : (
          <>
            <ListQuickAddButton itemType={itemType} />
            <IconButton
              label={t("list.menu.label")}
              icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
              data-testid="list-menu"
              onClick={() => setMenuOpen(true)}
            />
          </>
        )}
      </div>
      <Sheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={title}
        testId="list-menu-sheet"
      >
        <ul className="flex flex-col gap-1 pb-2">
          <li>
            <button
              type="button"
              className={MENU_ROW}
              data-testid="list-menu-select"
              onClick={() => {
                setMenuOpen(false);
                onStartSelection();
              }}
            >
              <MenuIcon>
                <ListChecks className="size-5" strokeWidth={1.75} />
              </MenuIcon>
              {t("list.selection.toggle")}
            </button>
          </li>
          {onOpenCatalog ? (
            <li>
              <button
                type="button"
                className={MENU_ROW}
                data-testid="list-menu-catalog"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenCatalog();
                }}
              >
                <MenuIcon>
                  <Search className="size-5" strokeWidth={1.75} />
                </MenuIcon>
                {t("list.menu.catalog")}
              </button>
            </li>
          ) : null}
          {statsHref ? (
            <li>
              <Link href={statsHref} className={MENU_ROW} data-testid="list-menu-stats">
                <MenuIcon>
                  <ChartColumn className="size-5" strokeWidth={1.75} />
                </MenuIcon>
                {t("list.menu.stats")}
              </Link>
            </li>
          ) : null}
        </ul>
      </Sheet>
    </header>
  );
}
