"use client";

import { useEffect, useState } from "react";
import { withPersonNames } from "@/application/people-places/item-person-names";
import { getCookbookUseCases } from "@/composition/client";
import { usePersonNames } from "@/components/people-places/use-person-names";
import type { Item, ItemPatch } from "@/domain/item";
import { finishDateChoiceOf, finishDatePatch, finishedStatusFor } from "@/domain/item-finish";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { domainColor } from "@/components/list-type-visual";
import { LinkedSection } from "@/components/links/linked-section";
import { ReadingDaysSection } from "@/components/reading-days/reading-days-section";
import {
  useBookReadingDays,
  type BookReadingDays,
} from "@/components/reading-days/use-book-reading-days";
import { RecipeCookedActions } from "@/components/recipes/recipe-cooked-actions";
import { useUndoDelete } from "@/components/UndoToast";
import { t } from "@/i18n";
import { FinishDateChoice } from "./finish-date-choice";
import { ItemEpisodes, NextEpisodeAction } from "./item-episodes";
import {
  HeroChips,
  HeroCover,
  HeroCreator,
  HeroRecommender,
  HeroStars,
  HeroTitle,
  ItemHero,
} from "./item-hero";
import {
  GotItButton,
  InCartButton,
  ItemQuickActions,
  PagesStepper,
  ReadTodayAction,
  StatusTabs,
} from "./item-quick-actions";
import { ItemQuotes } from "./item-quotes";
import { Impressions, Informations, Synopsis, TitledCard } from "./item-sections";
import { ShoppingQuantityFiche } from "./shopping-quantity-fiche";
import {
  creatorLine,
  heroRecommenderLine,
  impressionsKeys,
  informationRows,
  itemCoverSrc,
  itemDomain,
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
  const cookbookTitle = useCookbookTitle(item);
  const impressions = impressionsKeys(item);
  const music = item.type === "music_artist" || item.type === "music_track";

  return (
    <div className="flex flex-col gap-6">
      <Hero item={shown} ctx={ctx} onSave={onSave} headingLevel={headingLevel} />
      <QuickActions
        item={item}
        ctx={ctx}
        onSave={onSave}
        onReload={onReload}
        readingDays={readingDays}
      />
      {impressions !== null ? (
        <Impressions
          title={t(impressions.title)}
          addLabel={t(impressions.add)}
          notes={item.notes}
          color={domainColor(itemDomain(item))}
          onAdd={onEdit}
        />
      ) : null}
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
      <Informations
        rows={informationRows(shown, ctx, { cookbookTitle })}
        spotifyUrl={music ? item.spotifyUrl : null}
        soundcloudUrl={music ? item.soundcloudUrl : null}
        imdbId={item.type === "movie" ? item.imdbId : null}
      />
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

function Hero({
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
  const creator = creatorLine(item);
  const recommender = heroRecommenderLine(item);
  return (
    <ItemHero
      cover={<HeroCover type={item.type} title={item.title} src={itemCoverSrc(item)} />}
      stars={
        ratingApplies(item) ? (
          <HeroStars value={item.rating} onChange={(rating) => void onSave({ rating })} />
        ) : null
      }
    >
      <HeroTitle level={headingLevel}>{item.title}</HeroTitle>
      {creator ? <HeroCreator>{creator}</HeroCreator> : null}
      {recommender ? <HeroRecommender>{recommender}</HeroRecommender> : null}
      <HeroChips
        domain={itemDomain(item)}
        status={statusChipLabel(item, ctx)}
        notOwned={showsNotOwnedChip(item)}
      />
    </ItemHero>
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
  const gotIt = useGotIt(item, onSave);
  const options = quickStatusOptions(item);
  const series = item.type === "movie" && item.mediaKind === "series";
  const hasContent =
    options.length > 0 || item.type === "shopping" || item.type === "recipe" || series;
  if (!hasContent) return null;

  return (
    <ItemQuickActions>
      {options.length > 0 && item.status !== null ? (
        <StatusTabs
          options={options}
          value={item.status}
          onChange={(status) => void onSave(statusChangePatch(item, status, ctx.todayKey))}
        />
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
      {showsNotOwnedChip(item) ? <GotItButton onPress={gotIt} /> : null}
      {pagesStepperApplies(item) ? (
        <PagesStepper
          pagesRead={item.pagesRead}
          pageCount={item.pageCount}
          color={domainColor(itemDomain(item))}
          onChange={(pagesRead) => void onSave({ pagesRead })}
        />
      ) : null}
      {item.type === "book" ? <ReadTodayAction book={item} today={readingDays.today} /> : null}
      {series ? <NextEpisodeAction item={item} onSave={onSave} /> : null}
      {item.type === "shopping" ? <ShoppingQuantityFiche item={item} /> : null}
      {item.type === "shopping" ? (
        <InCartButton
          checked={item.checked}
          onToggle={() => void onSave({ checked: !item.checked })}
        />
      ) : null}
      {item.type === "recipe" ? (
        <RecipeCookedActions itemId={item.id} onRecorded={onReload} />
      ) : null}
    </ItemQuickActions>
  );
}

/** « Je l'ai » (018): clears « Pas encore chez moi », with « Annuler » in the toast. */
function useGotIt(item: Item, onSave: ItemReadViewProps["onSave"]): () => void {
  const { showUndo } = useUndoDelete();
  return () =>
    void onSave({ notOwned: false }).then(() =>
      showUndo({
        message: t("books.wishlist.gotItToast", { title: item.title }),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await onSave({ notOwned: true });
        },
      }),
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
