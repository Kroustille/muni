"use client";

import { useState } from "react";
import { assignBooksToSeries } from "@/application/books/assign-series-bulk";
import { collectLibrarySeriesNames } from "@/application/books/book-library-filters";
import { assignMoviesToFranchise } from "@/application/movies/assign-franchise-bulk";
import { collectLibraryFranchiseNames } from "@/application/movies/movie-library-filters";
import { getItemUseCases, withoutCelebrations } from "@/composition/client";
import { BulkSagaSheet } from "@/components/lists/bulk-saga-sheet";
import { BulkSeriesSheet } from "@/components/lists/bulk-series-sheet";
import { ListSelectionBar } from "@/components/lists/ListSelectionBar";
import { Button } from "@/components/ui/Button";
import type { Item, ItemType } from "@/domain/item";
import { t } from "@/i18n";

export type ListBulkProps = {
  itemType: ItemType;
  items: readonly Item[];
  selectedIds: ReadonlySet<string>;
  onDelete: (items: Item[]) => void;
  /** Leaves selection mode after an action. */
  onDone: () => void;
};

/**
 * Bulk selection (007): delete, assign books to a series, films to a saga. Bulk writes never
 * celebrate (016 FR-045).
 */
export function ListBulk({ itemType, items, selectedIds, onDelete, onDone }: ListBulkProps) {
  const [seriesOpen, setSeriesOpen] = useState(false);
  const [sagaOpen, setSagaOpen] = useState(false);
  const selected = items.filter((item) => selectedIds.has(item.id));

  return (
    <>
      <ListSelectionBar
        selectedCount={selected.length}
        onClearSelection={onDone}
        onBulkDelete={() => onDelete(selected)}
        extraActions={
          itemType === "book" ? (
            <Button variant="secondary" onClick={() => setSeriesOpen(true)}>
              {t("list.selection.assignSeries")}
            </Button>
          ) : itemType === "movie" ? (
            <Button variant="secondary" onClick={() => setSagaOpen(true)}>
              {t("list.selection.assignSaga")}
            </Button>
          ) : null
        }
      />
      {itemType === "book" ? (
        <BulkSeriesSheet
          open={seriesOpen}
          onClose={() => setSeriesOpen(false)}
          seriesSuggestions={collectLibrarySeriesNames(items)}
          onConfirm={async (seriesName, seriesPosition) => {
            const { patches } = assignBooksToSeries({
              books: [...items],
              ids: [...selectedIds],
              seriesName,
              seriesPosition,
            });
            const useCases = await getItemUseCases();
            await withoutCelebrations(async () => {
              for (const patch of patches) {
                await useCases.updateItem(patch.id, {
                  seriesName: patch.seriesName,
                  seriesPosition: patch.seriesPosition,
                });
              }
            });
            onDone();
          }}
        />
      ) : null}
      {itemType === "movie" ? (
        <BulkSagaSheet
          open={sagaOpen}
          onClose={() => setSagaOpen(false)}
          franchiseSuggestions={collectLibraryFranchiseNames(items)}
          onConfirm={async (franchiseName, franchiseOrder) => {
            const { patches } = assignMoviesToFranchise({
              movies: [...items],
              ids: [...selectedIds],
              franchiseName,
              franchiseOrder,
            });
            const useCases = await getItemUseCases();
            await withoutCelebrations(async () => {
              for (const patch of patches) {
                await useCases.updateItem(patch.id, {
                  franchiseName: patch.franchiseName,
                  franchiseOrder: patch.franchiseOrder,
                  franchiseId: patch.franchiseId,
                });
              }
            });
            onDone();
          }}
        />
      ) : null}
    </>
  );
}
