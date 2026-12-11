"use client";

import { useId } from "react";

import { t } from "@/i18n";

export type NotOwnedSwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/**
 * « Pas encore chez moi » in the book edit form (018): a switch, independent of the status, with
 * the hint that the book then shows in « Pas chez moi » and on the share link.
 */
export function NotOwnedSwitch({ checked, onChange }: NotOwnedSwitchProps) {
  const labelId = useId();
  const hintId = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span id={labelId} className="text-sm font-semibold text-encre">
          {t("books.wishlist.notOwned")}
        </span>
        <span id={hintId} className="text-[0.8125rem] text-sourdine">
          {t("books.wishlist.editHint")}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        onClick={() => onChange(!checked)}
        className="relative inline-flex h-11 w-[3.25rem] shrink-0 items-center justify-center rounded-full"
        data-testid="edit-not-owned"
      >
        <span
          aria-hidden
          className={`relative h-7 w-12 rounded-full border transition-colors duration-150 ${
            checked ? "border-plume bg-plume" : "border-[var(--controle)] bg-brume"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 size-[1.375rem] rounded-full shadow-sm transition-transform duration-150 motion-reduce:transition-none ${
              checked ? "translate-x-5 bg-carte" : "translate-x-0 bg-[var(--controle)]"
            }`}
          />
        </span>
      </button>
    </div>
  );
}
