"use client";

import type { ReactNode } from "react";

import { GoneRestore, useWordsLeft } from "@/components/direct-edit/gone-restore";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";

export type ItemGoneProps = {
  /** Deleted on this device's copy, still restorable. */
  item: Item;
  /** It was on screen when it was deleted somewhere else. */
  deletedMeanwhile: boolean;
  /** An item deleted for good: what an unknown address shows. */
  otherwise: ReactNode;
};

/**
 * A book, a film or an idea deleted from another device while it was read here, or with words left in it
 * (028 US4): « Restaurer » brings it back.
 */
export function ItemGone({ item, deletedMeanwhile, otherwise }: ItemGoneProps) {
  const owner = { kind: item.type === "idea" ? "idea" : "item", id: item.id } as const;
  const wordsLeft = useWordsLeft(owner);
  if (!deletedMeanwhile && wordsLeft === null) return null;
  if (!deletedMeanwhile && !wordsLeft) return otherwise;
  return (
    <div className="flex flex-col items-center gap-4 py-12 text-center">
      <p role="status" className="text-sourdine" data-testid="item-gone">
        {t("edit.gone")}
      </p>
      <GoneRestore owner={owner} />
    </div>
  );
}
