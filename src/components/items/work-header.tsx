"use client";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { itemEdit } from "@/application/direct-edit/work-edits";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { FieldRead } from "@/components/direct-edit/field-read";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { recommenderLabel } from "@/components/fields/labels";
import type { Item } from "@/domain/item";
import { isFinished } from "@/domain/item-finish";
import { t } from "@/i18n";

import {
  HERO_TITLE_CLASS,
  HeroChips,
  HeroCover,
  HeroCreator,
  HeroRecommender,
  HeroStars,
  ItemHero,
} from "./item-hero";
import {
  filmMakerLine,
  itemCoverSrc,
  itemDomain,
  ratingApplies,
  showsNotOwnedChip,
  statusChipLabel,
  type ReadContext,
} from "./item-read-model";

/** « Étoiles ajoutées », « modifiées » or « retirées ». */
export function starsMessage(before: number | null, after: number | null): string {
  if (after === null) return t("edit.removed.stars");
  return t(before === null ? "edit.added.stars" : "edit.saved.stars");
}

/** Cover, title, author and year, « Conseillé par », chips and stars of a book or a film (028). */
export function WorkHeader({
  item,
  ctx,
  headingLevel,
  onRecommender,
  onFinishDay,
}: {
  /** With the current names of its people (`withPersonNames`). */
  item: Item;
  ctx: ReadContext;
  headingLevel: 1 | 2;
  /** Opens the sheet « Conseillé par ». */
  onRecommender(): void;
  /** Opens the sheet of the day it was finished. */
  onFinishDay(): void;
}) {
  const { save } = useDirectEdit();
  const { id, title, rating } = item;
  const status = statusChipLabel(item, ctx);

  return (
    <ItemHero
      cover={
        // At the top: its fields to touch make the column beside it taller than the cover.
        <HeroCover type={item.type} title={title} src={itemCoverSrc(item)} className="self-start" />
      }
      stars={
        ratingApplies(item) ? (
          <HeroStars
            value={rating}
            onChange={(next) =>
              void save(
                itemEdit(id, () => ({ rating: next })),
                starsMessage(rating, next),
              )
            }
          />
        ) : null
      }
    >
      <div className="flex w-full flex-col items-start">
        <div className="w-full">
          <DirectText
            field="title"
            name={t("edit.name.title")}
            as={headingLevel === 1 ? "h1" : "h2"}
            value={title}
            rules={TEXT_RULES.item.title!}
            className={HERO_TITLE_CLASS}
            edit={(value) => itemEdit(id, () => ({ title: value ?? "" }))}
            messages={{
              changed: t("edit.saved.title"),
              tooLong: t("validation.titleTooLong"),
            }}
          />
          <UnfinishedOffer field="title" />
        </div>
        {item.type === "book" ? <BookAuthor item={item} /> : <FilmMaker item={item} />}
        <RecommendedBy item={item} onOpen={onRecommender} />
      </div>
      <HeroChips
        domain={itemDomain(item)}
        status={status}
        notOwned={showsNotOwnedChip(item)}
        touched={
          isFinished(item)
            ? (chip) => (
                <FieldRead
                  field="finishedOn"
                  pattern="date"
                  name={t(item.type === "book" ? "edit.name.readOn" : "edit.name.watchedOn")}
                  value={status ?? undefined}
                  onOpen={onFinishDay}
                >
                  {chip}
                </FieldRead>
              )
            : undefined
        }
      />
    </ItemHero>
  );
}

/** « Conseillé par Camille », under the title; its sheet opens on a tap. */
export function RecommendedBy({ item, onOpen }: { item: Item; onOpen(): void }) {
  const name = item.recommendedBy?.trim() ?? "";
  if (name === "") return null;
  return (
    <FieldRead
      field="recommendedBy"
      pattern="person"
      name={t("edit.name.recommendedBy")}
      value={name}
      onOpen={onOpen}
    >
      <HeroRecommender>{recommenderLabel(name)}</HeroRecommender>
    </FieldRead>
  );
}

/** « Justine Triet · 2023 »: the catalog says it, nothing to touch. */
function FilmMaker({ item }: { item: Item }) {
  const line = filmMakerLine(item);
  return line === null ? null : <HeroCreator>{line}</HeroCreator>;
}

const YEAR_CLASS = "text-base leading-snug font-medium text-sourdine tabular-nums";

/** « Hervé Le Tellier » is touched, « · 2020 » isn't. */
function BookAuthor({ item }: { item: Item }) {
  const { openField } = useDirectEdit();
  const { id, author, publicationYear: year } = item;
  const named = (author?.trim() ?? "") !== "" || openField === "author";
  return (
    // The year goes under a long author, rather than after the end of its last line.
    <div className="flex w-full flex-wrap items-center gap-x-1.5">
      <DirectText
        field="author"
        name={t("edit.name.author")}
        value={author}
        rules={TEXT_RULES.item.author!}
        className="text-base leading-snug font-medium text-sourdine"
        placeholder={t("field.author")}
        edit={(value) => itemEdit(id, () => ({ author: value }))}
        messages={{
          changed: t("edit.saved.author"),
          added: t("edit.added.author"),
          removed: t("edit.removed.author"),
          tooLong: t("validation.textTooLong"),
        }}
      />
      {year === null ? null : (
        <span className={YEAR_CLASS}>{named ? `· ${year}` : String(year)}</span>
      )}
      <UnfinishedOffer field="author" />
    </div>
  );
}
