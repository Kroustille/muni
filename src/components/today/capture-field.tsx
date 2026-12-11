"use client";

import { Lightbulb, Plus } from "lucide-react";

import { useQuickAdd } from "@/components/quick-add/quick-add-context";
import { t } from "@/i18n";

/**
 * Aujourd'hui capture field (FR-041, ui-routes « Aujourd'hui »): a button styled as a field that
 * opens quick-add on « Tout ». The + bottom-bar slot stays the screen's primary action.
 * 021 FR-008: a sibling « Idée » shortcut at its trailing edge opens quick-add on « Idée »; the
 * two buttons share one wrapper styled as the field (a button cannot hold another).
 */
export function CaptureField() {
  const { openQuickAdd } = useQuickAdd();
  return (
    <div className="flex min-h-14 w-full items-stretch rounded-card border border-trait bg-carte transition-colors duration-150 hover:border-controle">
      <button
        type="button"
        data-testid="today-capture"
        onClick={() => openQuickAdd("all")}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-l-card px-3.5 text-left text-[0.9375rem] text-sourdine"
      >
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-aube-pale text-aube-texte"
        >
          <Plus className="size-[18px]" strokeWidth={2.6} />
        </span>
        <span className="min-w-0 truncate">{t("quickAdd.placeholder")}</span>
      </button>
      <span aria-hidden className="my-3 w-px shrink-0 bg-trait" />
      <button
        type="button"
        data-testid="today-capture-idea"
        aria-label={t("today.capture.ideaLabel")}
        onClick={() => openQuickAdd("idea")}
        className="flex min-h-11 min-w-11 shrink-0 items-center gap-1.5 rounded-r-card px-3.5 text-[0.8125rem] text-sourdine transition-colors duration-150 hover:text-encre"
      >
        <Lightbulb aria-hidden className="size-[18px] text-plume" strokeWidth={1.9} />
        <span>{t("today.capture.idea")}</span>
      </button>
    </div>
  );
}
