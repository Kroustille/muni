"use client";

import { Lightbulb } from "lucide-react";

import { rowMetaParts } from "@/application/lists/list-view";
import { domainColor, domainTint } from "@/components/list-type-visual";
import type { ItemRowProps } from "@/components/rows/cover-row";
import { ListRow } from "@/components/rows/ListRow";
import { formatRowMeta } from "@/components/rows/row-parts";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { Item } from "@/domain/item";

export type IdeaRowProps = Omit<ItemRowProps<Item & { type: "idea" }>, "coverSrc">;

/**
 * Idée (021 FR-021): the `Lightbulb` tile in plume (no cover), the display title on two lines at
 * most, « notée hier » / « réalisée … » / « archivée … », and no trailing indicator.
 */
export function IdeaRow({ item, tab, todayKey, timeZone, behavior }: IdeaRowProps) {
  return (
    <ListRow
      {...behavior}
      itemId={item.id}
      title={ideaDisplayTitle(item)}
      meta={formatRowMeta(rowMetaParts(item, tab, timeZone), todayKey)}
      leading={
        <span
          aria-hidden
          className="flex size-[34px] items-center justify-center rounded-[10px]"
          style={{ backgroundColor: domainTint("idea", 16), color: domainColor("idea") }}
        >
          <Lightbulb className="size-[18px]" strokeWidth={1.9} />
        </span>
      }
    />
  );
}
