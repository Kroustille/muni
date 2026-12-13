"use client";

import { rowIndicator, rowMetaParts, type ListTabId } from "@/application/lists/list-view";
import { withPersonNames } from "@/application/people-places/item-person-names";
import type { DomainId } from "@/components/list-type-visual";
import { usePersonNames } from "@/components/people-places/use-person-names";
import { ListRow, type RowBehavior } from "@/components/rows/ListRow";
import { formatRowMeta, RowIndicatorView } from "@/components/rows/row-parts";
import { Cover } from "@/components/ui/Cover";
import type { Item } from "@/domain/item";

/** Props every typed row takes from the list. */
export type ItemRowProps<T extends Item = Item> = {
  item: T;
  /** Current tab (the meta line shows the finish month on Lus / Vus). */
  tab: ListTabId | null;
  todayKey: string;
  timeZone: string;
  /** Cover or poster URL; the domain placeholder shows without it. */
  coverSrc?: string | null;
  behavior: RowBehavior;
};

/** Row with a cover `s` (or its placeholder), the meta line and the trailing indicator. */
export function CoverRow({
  item,
  tab,
  todayKey,
  timeZone,
  coverSrc,
  behavior,
  domain,
}: ItemRowProps & { domain: DomainId }) {
  // 017: « Conseillé par Camille » reads the person's current name.
  const shown = withPersonNames(item, usePersonNames());
  const meta = formatRowMeta(rowMetaParts(shown, tab, timeZone), todayKey);
  return (
    <ListRow
      {...behavior}
      itemId={item.id}
      title={item.title}
      meta={meta || undefined}
      leading={<Cover title={item.title} domain={domain} src={coverSrc} size="s" />}
      trailing={<RowIndicatorView indicator={rowIndicator(shown)} />}
    />
  );
}
