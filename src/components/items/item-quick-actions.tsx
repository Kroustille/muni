"use client";

import { Check, PackageCheck } from "lucide-react";
import { useRef, type ReactNode } from "react";

import { ReadTodayButton } from "@/components/reading-days/read-today-button";
import type { BookReadingDays } from "@/components/reading-days/use-book-reading-days";
import { useReadToday } from "@/components/reading-days/use-read-today";
import { Button } from "@/components/ui/Button";
import { SegmentedTabList } from "@/components/ui/SegmentedTabs";
import type { Item, ItemStatus } from "@/domain/item";
import { t } from "@/i18n";
import type { StatusOption } from "./item-read-model";

/**
 * The quick actions of an item's page (016 FR-033), one piece each, with values and callbacks:
 * the page decides what a press writes. `FinishDateChoice` and `NextEpisodeAction` go here too.
 */
export function ItemQuickActions({ children }: { children: ReactNode }) {
  return (
    <section aria-label={t("detail.quickActions")} className="flex flex-col gap-3">
      {children}
    </section>
  );
}

/** « À lire · En cours · Lu »; pressing the current status does nothing. */
export function StatusTabs({
  options,
  value,
  onChange,
}: {
  /** `quickStatusOptions(item)`. */
  options: StatusOption[];
  value: ItemStatus;
  onChange: (status: ItemStatus) => void;
}) {
  return (
    <div className="overflow-x-auto" data-testid="detail-status">
      <SegmentedTabList
        label={t("field.status")}
        options={options}
        value={value}
        onChange={(status: ItemStatus) => {
          if (status !== value) onChange(status);
        }}
      />
    </div>
  );
}

/** « Je l'ai » (018): the reverse of « Pas encore chez moi ». */
export function GotItButton({ onPress }: { onPress: () => void }) {
  return (
    <Button
      variant="secondary"
      className="self-start"
      data-testid="detail-got-it"
      onClick={() => onPress()}
    >
      <PackageCheck className="size-5" strokeWidth={1.75} aria-hidden />
      {t("books.wishlist.gotIt")}
    </Button>
  );
}

/**
 * « J'ai lu aujourd'hui » (026 FR-007). Pressing it while the page field has the focus saves the
 * typed page first, which records today: that same tap must not then open « Où en es-tu ? ».
 */
export function ReadTodayAction({ book, today }: { book: Item; today: BookReadingDays["today"] }) {
  const { pressed, onPress, sheet } = useReadToday({ book, ...today });
  const pressedAtStart = useRef<boolean | null>(null);
  return (
    <div
      // Hidden, with its place kept, until the days are read: it never shows the wrong state.
      className={today.loaded ? "flex" : "invisible flex"}
      onPointerDown={() => {
        pressedAtStart.current = pressed;
      }}
    >
      <ReadTodayButton
        title={book.title}
        pressed={pressed}
        onPress={() => {
          const recordedMeanwhile = pressedAtStart.current === false && pressed;
          pressedAtStart.current = null;
          if (!recordedMeanwhile) onPress();
        }}
      />
      {sheet}
    </div>
  );
}

/** How far in the book; nothing without a number of pages. */
export function PagesProgress({
  page,
  total,
  color,
}: {
  page: number;
  total: number | null;
  color: string;
}) {
  if (!total) return null;
  const percent = Math.min(100, Math.round((page / total) * 100));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-label={t("detail.pages.progress", { page, total: String(total) })}
      className="h-1.5 overflow-hidden rounded-full bg-trait"
    >
      <span
        className="block h-full rounded-full"
        style={{ width: `${percent}%`, backgroundColor: color }}
      />
    </div>
  );
}

/** « Dans le panier » of a shopping item. */
export function InCartButton({ checked, onToggle }: { checked: boolean; onToggle: () => void }) {
  return (
    <Button
      variant="secondary"
      className="self-start"
      aria-pressed={checked}
      data-testid="detail-shopping-check"
      onClick={() => onToggle()}
    >
      <span
        aria-hidden
        className={`flex size-5 shrink-0 items-center justify-center rounded-[6px] border ${
          checked ? "border-plume bg-plume text-carte" : "border-controle"
        }`}
      >
        {checked ? <Check className="size-3.5" strokeWidth={2.6} /> : null}
      </span>
      {t("detail.shopping.inCart")}
    </Button>
  );
}
