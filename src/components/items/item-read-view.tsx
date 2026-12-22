"use client";

import { Check, Minus, PackageCheck, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { withPersonNames } from "@/application/people-places/item-person-names";
import { getCookbookUseCases } from "@/composition/client";
import { usePersonNames } from "@/components/people-places/use-person-names";
import type { Item, ItemPatch, ItemStatus } from "@/domain/item";
import { finishDateChoiceOf, finishDatePatch, finishedStatusFor } from "@/domain/item-finish";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { domainColor, LIST_TYPE_VISUAL } from "@/components/list-type-visual";
import { LinkedSection } from "@/components/links/linked-section";
import { ReadTodayButton } from "@/components/reading-days/read-today-button";
import { ReadingDaysSection } from "@/components/reading-days/reading-days-section";
import {
  useBookReadingDays,
  type BookReadingDays,
} from "@/components/reading-days/use-book-reading-days";
import { useReadToday } from "@/components/reading-days/use-read-today";
import { MovieStreamingSection } from "@/components/movies/movie-streaming-section";
import { ExternalLinkActions } from "@/components/music/external-link-actions";
import { RecipeCookedActions } from "@/components/recipes/recipe-cooked-actions";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { chipClasses } from "@/components/ui/chip-styles";
import { useUndoDelete } from "@/components/UndoToast";
import { Cover } from "@/components/ui/Cover";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedTabList } from "@/components/ui/SegmentedTabs";
import { Stars } from "@/components/ui/Stars";
import { t } from "@/i18n";
import { FinishDateChoice } from "./finish-date-choice";
import { ItemEpisodes, NextEpisodeAction } from "./item-episodes";
import { ItemQuotes } from "./item-quotes";
import { ShoppingQuantityFiche } from "./shopping-quantity-fiche";
import {
  creatorLine,
  heroRecommenderLine,
  impressionsKeys,
  informationRows,
  itemCoverSrc,
  itemDomain,
  pagesReadPatch,
  pagesStepperApplies,
  quickStatusOptions,
  ratingApplies,
  showsNotOwnedChip,
  statusChangePatch,
  statusChipLabel,
  type ReadContext,
} from "./item-read-model";

export type ItemReadViewProps = {
  item: Item;
  /** Single-field write (stars, status, pages, episode, check); offline like every local write. */
  onSave: (patch: ItemPatch) => Promise<Item>;
  /** Opens edit mode (« Ajouter tes impressions » uses it too). */
  onEdit: () => void;
  onDelete: () => void;
  /** Re-reads the item after writes made outside `onSave` (recipe « Cuisiné »). */
  onReload?: () => void;
  /** h1 on the page, h2 in the desktop split panel. */
  headingLevel?: 1 | 2;
};

function readContext(): ReadContext {
  return {
    todayKey: localCalendarDate(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

/** Read mode of an item (016 US6, FR-032/FR-033/FR-036): a page worth rereading. */
export function ItemReadView({
  item,
  onSave,
  onEdit,
  onDelete,
  onReload,
  headingLevel = 1,
}: ItemReadViewProps) {
  const ctx = readContext();
  // 017: « Conseillé par » and « Prêté à » show the person's current name.
  const shown = withPersonNames(item, usePersonNames());
  const readingDays = useBookReadingDays(item);

  return (
    <div className="flex flex-col gap-6">
      <ItemHero item={shown} ctx={ctx} onSave={onSave} headingLevel={headingLevel} />
      <QuickActions
        item={item}
        ctx={ctx}
        onSave={onSave}
        onReload={onReload}
        readingDays={readingDays}
      />
      <Impressions item={item} onEdit={onEdit} />
      {item.type === "recipe" ? <RecipeContent item={item} /> : null}
      {item.type === "book" || item.type === "movie" ? <ItemQuotes item={item} /> : null}
      {readingDays.section !== null ? <ReadingDaysSection {...readingDays.section} /> : null}
      {item.type === "movie" && item.mediaKind === "series" ? (
        <ItemEpisodes item={item} onSave={onSave} />
      ) : null}
      {item.type !== "shopping" ? (
        <LinkedSection target={{ kind: "item", id: item.id }} itemType={item.type} />
      ) : null}
      {item.synopsis ? <Synopsis text={item.synopsis} /> : null}
      <Informations item={shown} ctx={ctx} />
      <div>
        <button
          type="button"
          onClick={onDelete}
          data-testid="detail-delete"
          className="-ml-3 inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre"
        >
          {t("action.delete")}
        </button>
      </div>
    </div>
  );
}

function ItemHero({
  item,
  ctx,
  onSave,
  headingLevel,
}: {
  item: Item;
  ctx: ReadContext;
  onSave: ItemReadViewProps["onSave"];
  headingLevel: 1 | 2;
}) {
  const domain = itemDomain(item);
  const creator = creatorLine(item);
  const recommender = heroRecommenderLine(item);
  const notOwned = showsNotOwnedChip(item);
  const chip = statusChipLabel(item, ctx);
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const visual = LIST_TYPE_VISUAL[item.type];
  const Icon = visual.icon;

  return (
    <section className="@container">
      <div
        className="grid grid-cols-[92px_minmax(0,1fr)] grid-rows-[1fr_auto] items-end gap-x-3 @max-[12rem]:grid-cols-1"
        data-testid="detail-hero"
      >
        {item.type === "shopping" ? (
          <span
            aria-hidden
            className="row-span-2 flex size-[92px] items-center justify-center rounded-card @max-[12rem]:row-span-1"
            style={{ backgroundColor: visual.accentSoft, color: visual.accentColor }}
          >
            <Icon className="size-10" strokeWidth={1.5} />
          </span>
        ) : (
          <Cover
            title={item.title}
            domain={domain}
            src={itemCoverSrc(item)}
            size="m"
            className="row-span-2 shadow-carte @max-[20rem]:row-span-1"
          />
        )}
        {/* Under the cover when large text would cut the title's words beside it. */}
        <div className="flex min-w-0 flex-col items-start gap-1.5 @max-[12rem]:mt-3">
          <Heading
            className="max-w-full font-display text-[1.5rem] leading-[1.1] font-extrabold tracking-[-0.01em] break-words"
            data-testid="detail-title"
          >
            {item.title}
          </Heading>
          {creator ? (
            <p className="text-[0.8125rem] leading-snug font-medium text-sourdine">{creator}</p>
          ) : null}
          {recommender ? (
            <p
              data-testid="detail-recommended-by"
              className="text-[0.8125rem] leading-snug text-sourdine"
            >
              {recommender}
            </p>
          ) : null}
          {chip || notOwned ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {chip ? (
                <span data-testid="detail-status-chip">
                  <Chip domain={domain}>{chip}</Chip>
                </span>
              ) : null}
              {notOwned ? (
                <span
                  data-testid="detail-not-owned"
                  className={chipClasses("border border-trait bg-brume")}
                >
                  {t("books.wishlist.notOwned")}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        {/* Beside the cover, or across under it where five 44 px stars do not fit there (320 px). */}
        {ratingApplies(item) ? (
          <div
            data-testid="detail-stars"
            className="col-start-2 mt-1.5 -ml-2.5 @max-[20rem]:col-span-full"
          >
            <Stars value={item.rating} onChange={(rating) => void onSave({ rating })} />
          </div>
        ) : null}
      </div>
    </section>
  );
}

function QuickActions({
  item,
  ctx,
  onSave,
  onReload,
  readingDays,
}: {
  item: Item;
  ctx: ReadContext;
  onSave: ItemReadViewProps["onSave"];
  onReload?: () => void;
  readingDays: BookReadingDays;
}) {
  const options = quickStatusOptions(item);
  const series = item.type === "movie" && item.mediaKind === "series";
  const hasContent =
    options.length > 0 || item.type === "shopping" || item.type === "recipe" || series;
  if (!hasContent) return null;

  return (
    <section aria-label={t("detail.quickActions")} className="flex flex-col gap-3">
      {options.length > 0 && item.status !== null ? (
        <div className="overflow-x-auto" data-testid="detail-status">
          <SegmentedTabList
            label={t("field.status")}
            options={options}
            value={item.status}
            onChange={(status: ItemStatus) => {
              if (status !== item.status)
                void onSave(statusChangePatch(item, status, ctx.todayKey));
            }}
          />
        </div>
      ) : null}
      {(item.type === "book" || item.type === "movie") &&
      item.status !== null &&
      item.status === finishedStatusFor(item.type) ? (
        <FinishDateChoice
          key={item.id}
          type={item.type}
          value={finishDateChoiceOf(item, ctx.todayKey)}
          todayKey={ctx.todayKey}
          onChange={(choice) =>
            void onSave(finishDatePatch(item.type as "book" | "movie", choice, ctx.todayKey))
          }
        />
      ) : null}
      {showsNotOwnedChip(item) ? <GotItButton item={item} onSave={onSave} /> : null}
      {pagesStepperApplies(item) ? <PagesStepper item={item} onSave={onSave} /> : null}
      {item.type === "book" ? <ReadTodayAction book={item} today={readingDays.today} /> : null}
      {series ? <NextEpisodeAction item={item} onSave={onSave} /> : null}
      {item.type === "shopping" ? <ShoppingQuantityFiche item={item} /> : null}
      {item.type === "shopping" ? (
        <Button
          variant="secondary"
          className="self-start"
          aria-pressed={item.checked}
          data-testid="detail-shopping-check"
          onClick={() => void onSave({ checked: !item.checked })}
        >
          <span
            aria-hidden
            className={`flex size-5 items-center justify-center rounded-[6px] border ${
              item.checked ? "border-plume bg-plume text-carte" : "border-controle"
            }`}
          >
            {item.checked ? <Check className="size-3.5" strokeWidth={2.6} /> : null}
          </span>
          {t("detail.shopping.inCart")}
        </Button>
      ) : null}
      {item.type === "recipe" ? (
        <RecipeCookedActions itemId={item.id} onRecorded={onReload} />
      ) : null}
    </section>
  );
}

/** « Je l'ai » (018): clears « Pas encore chez moi », with « Annuler » in the toast. */
function GotItButton({ item, onSave }: { item: Item; onSave: ItemReadViewProps["onSave"] }) {
  const { showUndo } = useUndoDelete();
  return (
    <Button
      variant="secondary"
      className="self-start"
      data-testid="detail-got-it"
      onClick={() => {
        void onSave({ notOwned: false }).then(() =>
          showUndo({
            message: t("books.wishlist.gotItToast", { title: item.title }),
            actionLabel: t("action.cancel"),
            onUndo: async () => {
              await onSave({ notOwned: true });
            },
          }),
        );
      }}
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
function ReadTodayAction({ book, today }: { book: Item; today: BookReadingDays["today"] }) {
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

function PagesStepper({ item, onSave }: { item: Item; onSave: ItemReadViewProps["onSave"] }) {
  const stored = item.pagesRead ?? 0;
  const [draft, setDraft] = useState(String(stored));
  // Digits typed but not committed yet: a save landing meanwhile (the « + » tapped just before,
  // a sync) must not replace them, or Enter would commit the stale count and lose the typed one.
  const typing = useRef(false);
  const inputId = useId();
  const total = item.pageCount;

  useEffect(() => {
    if (!typing.current) setDraft(String(item.pagesRead ?? 0));
  }, [item.pagesRead]);

  const commit = (value: number | null) => {
    typing.current = false;
    const patch = pagesReadPatch(item, value);
    setDraft(String((patch ?? item).pagesRead ?? 0));
    if (patch !== null) void onSave(patch);
  };
  const commitDraft = () => commit(draft === "" ? null : Number(draft));

  const percent = total ? Math.min(100, Math.round((stored / total) * 100)) : null;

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
          {total ? (
            <span className="font-medium text-sourdine">
              {t("detail.pages.ofTotal", { total })}
            </span>
          ) : null}
        </span>
        <IconButton
          label={t("detail.pages.more")}
          icon={<Plus className="size-5" strokeWidth={2} />}
          variant="secondary"
          disabled={total !== null && stored >= total}
          onClick={() => commit(stored + 1)}
        />
      </div>
      {percent !== null ? (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label={t("detail.pages.progress", { page: stored, total: String(total) })}
          className="h-1.5 overflow-hidden rounded-full bg-trait"
        >
          <span
            className="block h-full rounded-full"
            style={{ width: `${percent}%`, backgroundColor: domainColor(itemDomain(item)) }}
          />
        </div>
      ) : null}
    </div>
  );
}

function Impressions({ item, onEdit }: { item: Item; onEdit: () => void }) {
  const keys = impressionsKeys(item);
  const titleId = useId();
  if (keys === null) return null;
  const notes = item.notes?.trim() ?? "";
  if (notes === "") {
    return (
      <Button variant="quiet" size="sm" className="-ml-3 self-start" onClick={onEdit}>
        <Plus className="size-4" strokeWidth={2} aria-hidden />
        {t(keys.add)}
      </Button>
    );
  }
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2"
      data-testid="detail-impressions"
    >
      <h2 id={titleId} className="surtitre">
        {t(keys.title)}
      </h2>
      <p
        className="border-l-3 py-0.5 pl-3 font-voice text-[1.0625rem] leading-[1.45] whitespace-pre-wrap"
        style={{ borderColor: domainColor(itemDomain(item)) }}
      >
        {notes}
      </p>
    </section>
  );
}

function RecipeContent({ item }: { item: Item }) {
  const ingredients = item.ingredients ?? [];
  const steps = item.steps ?? [];
  if (ingredients.length === 0 && steps.length === 0) return null;
  return (
    <>
      {ingredients.length > 0 ? (
        <TitledCard title={t("detail.ingredients")}>
          <ul className="flex flex-col">
            {ingredients.map((ingredient, index) => (
              <li
                key={`${ingredient.name}-${index}`}
                className="flex gap-3 border-t border-trait py-2 first:border-t-0"
              >
                <span className="w-20 shrink-0 font-semibold tabular-nums">
                  {ingredient.quantity}
                </span>
                <span className="min-w-0">{ingredient.name}</span>
              </li>
            ))}
          </ul>
        </TitledCard>
      ) : null}
      {steps.length > 0 ? (
        <TitledCard title={t("detail.steps")}>
          <ol className="flex flex-col gap-3">
            {steps.map((step, index) => (
              <li key={`${index}-${step}`} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2">
                <span className="font-display font-bold text-sourdine tabular-nums">
                  {index + 1}
                </span>
                <span className="whitespace-pre-wrap">{step}</span>
              </li>
            ))}
          </ol>
        </TitledCard>
      ) : null}
    </>
  );
}

function Synopsis({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 260;
  return (
    <TitledCard title={t("field.synopsis")} testId="detail-synopsis">
      <p
        className={`text-[0.9375rem] leading-relaxed whitespace-pre-line text-sourdine ${
          long && !expanded ? "line-clamp-4" : ""
        }`}
      >
        {text}
      </p>
      {long ? (
        <Button
          variant="quiet"
          size="sm"
          className="-ml-3 self-start"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t("detail.readLess") : t("detail.readMore")}
        </Button>
      ) : null}
    </TitledCard>
  );
}

function useCookbookTitle(item: Item): string | null {
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    if (item.type !== "recipe" || item.cookbookId === null) {
      setTitle(null);
      return;
    }
    let cancelled = false;
    void getCookbookUseCases().then(async (useCases) => {
      const cookbook = await useCases.getCookbook(item.cookbookId!);
      if (!cancelled) setTitle(cookbook?.title ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [item.type, item.cookbookId]);
  return title;
}

function Informations({ item, ctx }: { item: Item; ctx: ReadContext }) {
  const cookbookTitle = useCookbookTitle(item);
  const rows = informationRows(item, ctx, { cookbookTitle });
  const music = item.type === "music_artist" || item.type === "music_track";
  const hasLinks = music && Boolean(item.spotifyUrl?.trim() || item.soundcloudUrl?.trim());
  const streaming = item.type === "movie" && Boolean(item.imdbId?.trim());
  if (rows.length === 0 && !hasLinks && !streaming) return null;

  return (
    <TitledCard title={t("detail.information")} testId="detail-information">
      {rows.length > 0 ? (
        // Large text on a phone: the value goes under its label, which would leave it no room.
        <div className="@container">
          <dl className="grid grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[0.9375rem] @max-[12rem]:grid-cols-1">
            {rows.map((entry) => (
              <div key={entry.key} className="contents">
                <dt className="text-sourdine">{entry.label}</dt>
                <dd className="min-w-0 break-words">{entry.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      {hasLinks ? (
        <ExternalLinkActions spotifyUrl={item.spotifyUrl} soundcloudUrl={item.soundcloudUrl} />
      ) : null}
      {streaming ? <MovieStreamingSection imdbId={item.imdbId} /> : null}
    </TitledCard>
  );
}

function TitledCard({
  title,
  testId,
  children,
}: {
  title: string;
  testId?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cardClasses({ className: "flex flex-col gap-3" })}
      data-testid={testId}
    >
      <h2 id={id} className="text-lg">
        {title}
      </h2>
      {children}
    </section>
  );
}
