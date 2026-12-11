"use client";

import {
  Check,
  ExternalLink,
  PackageCheck,
  PackageOpen,
  ShoppingBasket,
  Trash2,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { statusOptionsFor } from "@/application/lists/list-view";
import { statusLabelKey } from "@/components/lists/list-config";
import { Sheet } from "@/components/ui/Sheet";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { Item, ItemStatus } from "@/domain/item";
import { t } from "@/i18n";

export type RowActionsSheetProps = {
  item: Item | null;
  onClose: () => void;
  onStatus: (item: Item, status: ItemStatus) => void;
  onCheck: (item: Item, checked: boolean) => void;
  /** Books: « Pas encore chez moi » (true) or « Je l'ai » (false), 018. */
  onNotOwned?: (item: Item, notOwned: boolean) => void;
  onDelete: (item: Item) => void;
};

const ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left font-semibold transition-colors duration-150 hover:bg-brume";

/**
 * Same choices as the swipes, without a gesture (WCAG 2.5.1): opened by a long-press, the
 * context-menu key or the row's « Actions » button. Status, open, quiet « Supprimer ».
 */
export function RowActionsSheet({
  item,
  onClose,
  onStatus,
  onCheck,
  onNotOwned,
  onDelete,
}: RowActionsSheetProps) {
  if (item === null) return null;
  const statuses = statusOptionsFor(item);
  const current = item.status;
  const notOwned = item.notOwned === true;

  return (
    <Sheet open onClose={onClose} title={ideaDisplayTitle(item)} testId="list-row-actions-sheet">
      <div className="flex flex-col gap-3 pb-2">
        {statuses.length > 0 ? (
          <fieldset className="min-w-0">
            <legend className="mb-1 text-[0.8125rem] font-semibold text-sourdine">
              {t("field.status")}
            </legend>
            <ul className="flex flex-col gap-1">
              {statuses.map((status) => {
                const selected = status === current;
                return (
                  <li key={status}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      data-testid={`list-row-action-status-${status}`}
                      className={`${ROW} ${selected ? "bg-plume-pale text-plume" : "text-encre"}`}
                      onClick={() => {
                        onClose();
                        if (!selected) onStatus(item, status);
                      }}
                    >
                      <span aria-hidden className="inline-flex size-5 items-center justify-center">
                        {selected ? <Check className="size-5" strokeWidth={2} /> : null}
                      </span>
                      {t(statusLabelKey(status))}
                    </button>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ) : null}
        <ul className="flex flex-col gap-1 border-t border-trait pt-3">
          {item.type === "shopping" ? (
            <li>
              <button
                type="button"
                data-testid="list-row-action-check"
                className={`${ROW} text-encre`}
                onClick={() => {
                  onClose();
                  onCheck(item, !item.checked);
                }}
              >
                <span aria-hidden className="inline-flex text-sourdine">
                  {item.checked ? (
                    <Undo2 className="size-5" strokeWidth={1.75} />
                  ) : (
                    <ShoppingBasket className="size-5" strokeWidth={1.75} />
                  )}
                </span>
                {t(item.checked ? "list.swipe.uncheck" : "list.swipe.check")}
              </button>
            </li>
          ) : null}
          {item.type === "book" && onNotOwned !== undefined ? (
            <li>
              <button
                type="button"
                data-testid={notOwned ? "row-action-got-it" : "row-action-not-owned"}
                className={`${ROW} text-encre`}
                onClick={() => {
                  onClose();
                  onNotOwned(item, !notOwned);
                }}
              >
                <span aria-hidden className="inline-flex text-sourdine">
                  {notOwned ? (
                    <PackageCheck className="size-5" strokeWidth={1.75} />
                  ) : (
                    <PackageOpen className="size-5" strokeWidth={1.75} />
                  )}
                </span>
                {t(notOwned ? "books.wishlist.gotIt" : "books.wishlist.notOwned")}
              </button>
            </li>
          ) : null}
          <li>
            <Link
              href={`/items/${item.id}`}
              data-testid="list-row-action-open"
              className={`${ROW} text-encre`}
              onClick={onClose}
            >
              <span aria-hidden className="inline-flex text-sourdine">
                <ExternalLink className="size-5" strokeWidth={1.75} />
              </span>
              {t("list.row.open")}
            </Link>
          </li>
          <li>
            <button
              type="button"
              data-testid="list-row-action-delete"
              className={`${ROW} text-sourdine`}
              onClick={() => {
                onClose();
                onDelete(item);
              }}
            >
              <span aria-hidden className="inline-flex">
                <Trash2 className="size-5" strokeWidth={1.75} />
              </span>
              {t("action.delete")}
            </button>
          </li>
        </ul>
      </div>
    </Sheet>
  );
}
