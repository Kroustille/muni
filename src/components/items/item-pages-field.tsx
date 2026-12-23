"use client";

import { useRef } from "react";

import { itemEdit } from "@/application/direct-edit/work-edits";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectNumber } from "@/components/direct-edit/direct-number";
import { domainColor } from "@/components/list-type-visual";
import { pageErrorText } from "@/components/reading-days/where-are-you-sheet";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";

import { PagesProgress } from "./item-quick-actions";
import { itemDomain, pagesReadPatch, pagesStepperApplies } from "./item-read-model";

/** A typed page: digits only, within the book. An emptied field reads as page 0. */
export function parsePage(text: string, pageCount: number | null): number | { error: string } {
  const typed = text.trim();
  if (typed === "") return 0;
  const page = /^\d+$/u.test(typed) ? Number(typed) : Number.NaN;
  if (!Number.isSafeInteger(page)) return { error: pageErrorText("invalid", pageCount) };
  if (pageCount !== null && page > pageCount) return { error: pageErrorText("tooHigh", pageCount) };
  return page;
}

/**
 * The page reached (028 T2851): « p. 212 sur 336 », typed in place, − and + at once. No toast, as
 * always (026): the same buttons undo it. Only while the book is being read or paused.
 */
export function ItemPagesField({ item }: { item: Item }) {
  const { apply } = useDirectEdit();
  /** Emptied, not « 0 » typed: it clears the page, and records no reading day (026 FR-003). */
  const emptied = useRef(false);
  const { id, pageCount } = item;
  const page = item.pagesRead ?? 0;
  const read = (value: number) =>
    pageCount === null
      ? t("detail.pages.only", { page: value })
      : t("detail.pages.progress", { page: value, total: String(pageCount) });

  return (
    <div className="flex flex-col gap-2" data-testid="detail-pages">
      <DirectNumber
        field="page"
        name={t("edit.name.page")}
        value={page}
        read={read}
        parse={(text) => {
          emptied.current = text.trim() === "";
          return parsePage(text, pageCount);
        }}
        onCommit={async (value) => {
          const next = emptied.current ? null : value;
          emptied.current = false;
          // Left for « À lire » meanwhile: a book that isn't being read has no page.
          await apply(
            itemEdit(id, (current) =>
              pagesStepperApplies(current) ? (pagesReadPatch(current, next) ?? {}) : {},
            ),
          );
        }}
        step={{
          less: page > 0 ? page - 1 : null,
          more: pageCount === null || page < pageCount ? page + 1 : null,
          lessLabel: t("detail.pages.less"),
          moreLabel: t("detail.pages.more"),
        }}
      />
      <PagesProgress page={page} total={pageCount} color={domainColor(itemDomain(item))} />
    </div>
  );
}
