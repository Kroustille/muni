"use client";

import { Plus } from "lucide-react";

import type { ItemType } from "@/domain/item";
import { IconButton } from "@/components/ui/IconButton";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

import { useQuickAdd } from "./quick-add-context";

export type ListQuickAddButtonProps = {
  itemType: ItemType;
};

/**
 * List header « Ajouter » (ui-routes « List screens »): a quiet icon button on phones (the + tile
 * stays the screen's primary action), a secondary button from `md`. Opens quick-add on the
 * list's chip.
 */
export function ListQuickAddButton({ itemType }: ListQuickAddButtonProps) {
  const { openQuickAdd } = useQuickAdd();
  const open = () => openQuickAdd(itemType);
  return (
    <>
      <IconButton
        label={t("action.add")}
        data-testid="list-quick-add"
        className="md:hidden"
        icon={<Plus className="size-5" strokeWidth={2} />}
        onClick={open}
      />
      <button
        type="button"
        data-testid="list-quick-add-desktop"
        data-variant="secondary"
        className={buttonClasses({ variant: "secondary", className: "max-md:hidden" })}
        onClick={open}
      >
        <Plus className="size-5" strokeWidth={2} aria-hidden />
        {t("action.add")}
      </button>
    </>
  );
}
