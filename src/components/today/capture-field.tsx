"use client";

import { Plus } from "lucide-react";

import { useQuickAdd } from "@/components/quick-add/quick-add-context";
import { t } from "@/i18n";

/**
 * Aujourd'hui capture field (FR-041, ui-routes « Aujourd'hui »): a button styled as a field that
 * opens quick-add on « Tout ». The + bottom-bar slot stays the screen's primary action.
 */
export function CaptureField() {
  const { openQuickAdd } = useQuickAdd();
  return (
    <button
      type="button"
      data-testid="today-capture"
      onClick={() => openQuickAdd("all")}
      className="flex min-h-14 w-full items-center gap-3 rounded-card border border-trait bg-carte px-3.5 text-left text-[0.9375rem] text-sourdine transition-colors duration-150 hover:border-controle"
    >
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-aube-pale text-aube-texte"
      >
        <Plus className="size-[18px]" strokeWidth={2.6} />
      </span>
      <span className="min-w-0 truncate">{t("quickAdd.placeholder")}</span>
    </button>
  );
}
