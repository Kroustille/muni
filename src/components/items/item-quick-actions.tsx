"use client";

import { Check, Minus, PackageCheck, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { ReadTodayButton } from "@/components/reading-days/read-today-button";
import type { BookReadingDays } from "@/components/reading-days/use-book-reading-days";
import { useReadToday } from "@/components/reading-days/use-read-today";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedTabList } from "@/components/ui/SegmentedTabs";
import type { Item, ItemStatus } from "@/domain/item";
import { t } from "@/i18n";
import { pagesReadPatch, type StatusOption } from "./item-read-model";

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

/** « p. 212 sur 336 » with − and +, and its bar. */
export function PagesStepper({
  pagesRead,
  pageCount,
  color,
  onChange,
}: {
  pagesRead: number | null;
  pageCount: number | null;
  /** Of the bar. */
  color: string;
  /** Only for a page that changes; null when emptied. */
  onChange: (pagesRead: number | null) => void;
}) {
  const stored = pagesRead ?? 0;
  const [draft, setDraft] = useState(String(stored));
  // Digits typed but not committed yet: a save landing meanwhile (the « + » tapped just before,
  // a sync) must not replace them, or Enter would commit the stale count and lose the typed one.
  const typing = useRef(false);
  const inputId = useId();

  useEffect(() => {
    if (!typing.current) setDraft(String(pagesRead ?? 0));
  }, [pagesRead]);

  const commit = (value: number | null) => {
    typing.current = false;
    const patch = pagesReadPatch({ pagesRead, pageCount }, value);
    setDraft(String((patch ?? { pagesRead }).pagesRead ?? 0));
    if (patch !== null) onChange(patch.pagesRead);
  };
  const commitDraft = () => commit(draft === "" ? null : Number(draft));

  return (
    <div className="flex flex-col gap-2" data-testid="detail-pages">
      {/* Wraps under large system text (200 %) rather than pushing « + » off screen. */}
      <div className="flex flex-wrap items-center gap-1">
        <IconButton
          label={t("detail.pages.less")}
          icon={<Minus className="size-5" strokeWidth={2} />}
          variant="secondary"
          disabled={stored <= 0}
          onClick={() => commit(stored - 1)}
        />
        <label htmlFor={inputId} className="sr-only">
          {t("books.pagesRead")}
        </label>
        <span className="flex items-center gap-1.5 px-2 text-[0.9375rem] font-semibold tabular-nums">
          <span aria-hidden>{t("detail.pages.prefix")}</span>
          <input
            id={inputId}
            inputMode="numeric"
            value={draft}
            onChange={(event) => {
              typing.current = true;
              setDraft(event.target.value.replace(/\D/g, ""));
            }}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitDraft();
              }
            }}
            className="min-h-11 w-16 rounded-control border border-controle bg-carte text-center text-base tabular-nums"
          />
          {pageCount ? (
            <span className="font-medium text-sourdine">
              {t("detail.pages.ofTotal", { total: pageCount })}
            </span>
          ) : null}
        </span>
        <IconButton
          label={t("detail.pages.more")}
          icon={<Plus className="size-5" strokeWidth={2} />}
          variant="secondary"
          disabled={pageCount !== null && stored >= pageCount}
          onClick={() => commit(stored + 1)}
        />
      </div>
      <PagesProgress page={stored} total={pageCount} color={color} />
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
