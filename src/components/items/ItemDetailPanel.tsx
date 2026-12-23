"use client";

import Link from "next/link";
import { useUndoDelete } from "@/components/UndoToast";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";
import { DirectPage } from "./direct-page";
import { ItemGone } from "./item-gone";
import { useItem } from "./use-item";

export type ItemDetailPanelProps = {
  itemId: string;
  onUpdated?: () => void;
  /** After « Supprimer » (the undo toast is shown by the shell). */
  onDeleted?: () => void;
};

/** Desktop list + detail split: an item is edited here as on its page (028 FR-038). */
export function ItemDetailPanel({ itemId, onUpdated, onDeleted }: ItemDetailPanelProps) {
  const { deleteWithUndo } = useUndoDelete();
  const { item, deleted, deletedMeanwhile, reload } = useItem(itemId, onUpdated);

  if (item === undefined) {
    return (
      <div className="p-4 text-sm text-sourdine" aria-busy="true">
        {t("action.loading")}
      </div>
    );
  }

  if (item === null) {
    const notFound = <p className="p-4 text-sm text-sourdine">{t("item.notFound")}</p>;
    return deleted !== null ? (
      <ItemGone
        key={itemId}
        item={deleted}
        deletedMeanwhile={deletedMeanwhile}
        otherwise={notFound}
      />
    ) : (
      notFound
    );
  }

  return (
    <div
      className="max-h-[calc(100vh-8rem)] overflow-y-auto p-4"
      data-testid="item-page"
      data-editing="direct"
    >
      <div className="mb-2 flex justify-end">
        <Link
          href={`/items/${itemId}`}
          className={buttonClasses({ variant: "quiet", size: "sm" })}
          data-testid="detail-open-page"
        >
          {t("edit.openPage")}
        </Link>
      </div>
      <DirectPage
        item={item}
        headingLevel={2}
        onReload={reload}
        onDelete={() => void deleteWithUndo(item.id).then(() => onDeleted?.())}
      />
    </div>
  );
}
