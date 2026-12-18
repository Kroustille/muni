"use client";

import type { ReactNode } from "react";
import type { ListGroup } from "@/application/lists/list-view";
import { groupBooksByWork } from "@/application/books/work-grouping";
import { groupLabelKey } from "@/components/lists/list-config";
import type { Item, ItemType } from "@/domain/item";
import { t } from "@/i18n";

export type ListGroupsProps = {
  itemType: ItemType;
  groups: readonly ListGroup[];
  /** Renders one row; `as="div"` inside a book editions group. */
  renderRow: (item: Item, as?: "li" | "div") => ReactNode;
  /** « Vider » on « Dans le panier » (hidden while selecting). */
  onClearCart?: () => void;
};

function GroupHeading({
  id,
  itemType,
  group,
  onClearCart,
}: {
  id: string;
  itemType: ItemType;
  group: ListGroup;
  onClearCart?: () => void;
}) {
  const key = groupLabelKey(itemType, group.id);
  if (key === null) return null;
  const label = t("list.group.count", { label: t(key), count: group.items.length });
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 pt-3 pb-1">
      <h2 id={id} className="surtitre font-sans">
        {label}
      </h2>
      {group.id === "cart" && onClearCart ? (
        <button
          type="button"
          onClick={onClearCart}
          aria-label={t("list.cart.clearLabel")}
          data-testid="list-cart-clear"
          className="-my-2 min-h-11 rounded-control px-2 text-sm font-semibold text-plume hover:bg-plume-pale"
        >
          {t("list.cart.clear")}
        </button>
      ) : null}
    </div>
  );
}

/** Editions of one work (same Open Library work id) stay together under « 2 éditions ». */
function BookRows({
  items,
  renderRow,
}: {
  items: Item[];
  renderRow: ListGroupsProps["renderRow"];
}) {
  return groupBooksByWork(items).map((work) =>
    work.items.length === 1 ? (
      renderRow(work.items[0]!)
    ) : (
      <li key={work.groupKey} className="border-b border-trait pt-2">
        <p className="surtitre pb-1">{t("books.editions.count", { count: work.items.length })}</p>
        <div className="border-l-2 border-livre pl-2 [&>*:last-child]:border-b-0">
          {work.items.map((book) => renderRow(book, "div"))}
        </div>
      </li>
    ),
  );
}

/** Rows grouped as the tab asks (En cours / En pause, Récemment lus, Dans le panier). */
export function ListGroups({ itemType, groups, renderRow, onClearCart }: ListGroupsProps) {
  return (
    <div className="flex flex-col">
      {groups.map((group) => {
        const headingId = `list-group-${group.id}`;
        return (
          <section
            key={group.id}
            aria-labelledby={group.showHeader ? headingId : undefined}
            data-testid={`list-group-${group.id}`}
          >
            {group.showHeader ? (
              <GroupHeading
                id={headingId}
                itemType={itemType}
                group={group}
                onClearCart={onClearCart}
              />
            ) : null}
            {/* A size container: a row can lay out by its own width (025 ShoppingRow). */}
            <ul className="@container">
              {itemType === "book" ? (
                <BookRows items={group.items} renderRow={renderRow} />
              ) : (
                group.items.map((item) => renderRow(item))
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
