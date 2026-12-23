"use client";

import { useState } from "react";

import type { LineChange } from "@/application/direct-edit/line-change";
import {
  hasSource,
  ingredientOf,
  ingredientsEdit,
  linesFit,
  stepOf,
  stepsEdit,
} from "@/application/direct-edit/recipe-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { itemEdit } from "@/application/direct-edit/work-edits";
import { AddLine, type AddField } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectLines } from "@/components/direct-edit/direct-lines";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { FieldRead } from "@/components/direct-edit/field-read";
import { SettingsLine, SettingsSection } from "@/components/direct-edit/settings-section";
import { lineField, openLine } from "@/components/direct-edit/typed-field-logic";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { LinkedSection } from "@/components/links/linked-section";
import { domainColor } from "@/components/list-type-visual";
import { RecipeSourceSheet } from "@/components/recipe/recipe-source-sheet";
import { useCookbook } from "@/components/recipe/use-cookbooks";
import { RecipeCookedActions } from "@/components/recipes/recipe-cooked-actions";
import { readIngredientLine } from "@/domain/ingredient-line";
import type { Ingredient, Item } from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t, tPlural } from "@/i18n";

import type { DirectPageProps } from "./direct-page";
import { HERO_TITLE_CLASS, HeroChips, HeroCover, ItemHero } from "./item-hero";
import { ItemQuickActions } from "./item-quick-actions";
import {
  itemCoverSrc,
  itemDomain,
  settingRows,
  statusChipLabel,
  type ReadContext,
} from "./item-read-model";
import { ImpressionsSection, TitledCard } from "./item-sections";

/** A recipe's page: read at the stove, and edited where it is read (028 stage 3). */
export function RecipeReadView(props: DirectPageProps) {
  return (
    <DirectEditScope
      key={props.item.id}
      owner={{ kind: "item", id: props.item.id }}
      onSaved={props.onReload}
    >
      <RecipePage {...props} />
    </DirectEditScope>
  );
}

function RecipePage({ item, headingLevel, onReload, onDelete }: DirectPageProps) {
  const { open, openField } = useDirectEdit();
  const [sourceOpen, setSourceOpen] = useState(false);
  const cookbook = useCookbook(item.cookbookId);
  const ctx: ReadContext = {
    todayKey: localCalendarDate(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  const { id } = item;
  const ingredients = item.ingredients ?? [];
  const steps = item.steps ?? [];
  const shows = (list: string, lines: readonly unknown[]) =>
    lines.length > 0 || openLine(list, openField) !== null;

  const adds: AddField[] = [
    {
      field: "ingredients",
      label: t("detail.ingredients"),
      empty: !shows("ingredients", ingredients),
      onOpen: () => open(lineField("ingredients", 0, true)),
    },
    {
      field: "steps",
      label: t("detail.steps"),
      empty: !shows("steps", steps),
      onOpen: () => open(lineField("steps", 0, true)),
    },
    {
      field: "notes",
      label: t("recipe.edit.notes"),
      empty: (item.notes?.trim() ?? "") === "",
      onOpen: () => open("notes"),
    },
    {
      field: "source",
      label: t("recipe.source.cookbook"),
      empty: !hasSource(item),
      onOpen: () => setSourceOpen(true),
    },
  ]
    .filter(({ empty }) => empty)
    .map(({ empty: _empty, ...field }) => ({
      ...field,
      name: field.label.toLocaleLowerCase("fr"),
    }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <RecipeHeader item={item} ctx={ctx} headingLevel={headingLevel} />
        <EditHint />
      </div>
      <ItemQuickActions>
        <RecipeCookedActions itemId={id} onRecorded={() => void onReload()} />
      </ItemQuickActions>

      {shows("ingredients", ingredients) ? <Ingredients id={id} lines={ingredients} /> : null}
      {shows("steps", steps) ? <Steps id={id} lines={steps} /> : null}
      <CookingNotes item={item} />

      <SettingsSection>
        {settingRows(item, ctx, { cookbookTitle: sourceTitle(item, cookbook) }).map(
          ({ key, label, value }) => (
            <SettingsLine key={key} field={key} label={label}>
              <FieldRead
                field={key}
                pattern="person"
                name={t("recipe.edit.name.source")}
                value={value}
                onOpen={() => setSourceOpen(true)}
              >
                {value}
              </FieldRead>
            </SettingsLine>
          ),
        )}
      </SettingsSection>
      <AddLine fields={adds} />

      <LinkedSection target={{ kind: "item", id }} itemType={item.type} direct />

      <div>
        <button
          type="button"
          onClick={() => onDelete()}
          data-testid="detail-delete"
          className="-ml-3 inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre"
        >
          {t("action.delete")}
        </button>
      </div>

      <RecipeSourceSheet
        item={item}
        cookbook={cookbook}
        open={sourceOpen}
        onClose={() => setSourceOpen(false)}
      />
    </div>
  );
}

/** Null while it is read: a line that says the ouvrage is missing must not flash. */
function sourceTitle(item: Item, cookbook: ReturnType<typeof useCookbook>): string | null {
  if (!hasSource(item) || cookbook === undefined) return null;
  return cookbook?.title ?? t("recipe.source.missingCookbook");
}

function RecipeHeader({
  item,
  ctx,
  headingLevel,
}: {
  item: Item;
  ctx: ReadContext;
  headingLevel: 1 | 2;
}) {
  const { id, title } = item;
  return (
    <ItemHero
      cover={
        <HeroCover type={item.type} title={title} src={itemCoverSrc(item)} className="self-start" />
      }
    >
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
      <HeroChips domain={itemDomain(item)} status={statusChipLabel(item, ctx)} notOwned={false} />
    </ItemHero>
  );
}

/** Two columns, as they are stored: « 250 g », « farine ». */
function Ingredients({ id, lines }: { id: string; lines: readonly Ingredient[] }) {
  const refuse = (change: LineChange<Ingredient>) =>
    linesFit(lines, change) ? null : t("validation.textTooLong");
  return (
    <TitledCard title={t("detail.ingredients")} testId="recipe-ingredients">
      <DirectLines
        field="ingredients"
        name={t("recipe.edit.name.ingredients")}
        lines={lines}
        ordered={false}
        columns={[
          {
            name: t("recipe.edit.name.quantity"),
            text: ({ quantity }) => quantity,
            lines: "one",
            readClass: "w-20 shrink-0 font-semibold tabular-nums",
          },
          {
            name: t("recipe.edit.name.ingredient"),
            text: ({ name }) => name,
            lines: "one",
            // Under its quantity when large text leaves it no room beside it.
            readClass: "min-w-0 flex-[1_1_6rem]",
          },
        ]}
        build={ingredientOf}
        edit={(change) => ingredientsEdit(id, change)}
        refuse={refuse}
        readPasted={(line) => {
          const { quantity, name } = readIngredientLine(line);
          return [quantity, name];
        }}
        addLabel={t("action.addIngredient")}
        messages={{
          changed: t("recipe.edit.saved.ingredient"),
          added: t("recipe.edit.added.ingredient"),
          removed: t("recipe.edit.removed.ingredient"),
          several: (count) => tPlural("recipe.edit.added.ingredients", count),
        }}
      />
    </TitledCard>
  );
}

function Steps({ id, lines }: { id: string; lines: readonly string[] }) {
  const refuse = (change: LineChange<string>) =>
    linesFit(lines, change) ? null : t("validation.textTooLong");
  return (
    <TitledCard title={t("detail.steps")} testId="recipe-steps">
      <DirectLines
        field="steps"
        name={t("recipe.edit.name.steps")}
        lines={lines}
        ordered
        divided={false}
        columns={[
          {
            name: t("recipe.edit.name.step"),
            text: (step) => step,
            lines: "many",
            returns: "next",
          },
        ]}
        build={stepOf}
        edit={(change) => stepsEdit(id, change)}
        refuse={refuse}
        lineName={(at) => t("recipe.edit.name.stepNumber", { number: at + 1 })}
        addLabel={t("action.addStep")}
        messages={{
          changed: t("recipe.edit.saved.step"),
          added: t("recipe.edit.added.step"),
          removed: t("recipe.edit.removed.step"),
          several: (count) => tPlural("recipe.edit.added.steps", count),
        }}
      />
    </TitledCard>
  );
}

/** « Tes notes de cuisine », with its title as soon as there is a word, or a cursor. */
function CookingNotes({ item }: { item: Item }) {
  const { id, notes } = item;
  return (
    <>
      {/* Always mounted: typed words stay on screen until they are read back. */}
      <div className="not-has-[[data-field]]:hidden">
        <ImpressionsSection title={t("detail.cookingNotes")}>
          <DirectText
            field="notes"
            name={t("recipe.edit.name.notes")}
            value={notes}
            rules={TEXT_RULES.item.notes!}
            className="font-voice text-[1.0625rem] leading-[1.45]"
            placeholder={t("detail.addCookingNotes")}
            edit={(value) => itemEdit(id, () => ({ notes: value }))}
            messages={{
              changed: t("recipe.edit.saved.notes"),
              added: t("recipe.edit.added.notes"),
              removed: t("recipe.edit.removed.notes"),
              tooLong: t("validation.textTooLong"),
            }}
            frame={(text) => (
              <div
                className="border-l-3 py-0.5 pl-3"
                style={{ borderColor: domainColor(itemDomain(item)) }}
              >
                {text}
              </div>
            )}
          />
        </ImpressionsSection>
      </div>
      <UnfinishedOffer field="notes" />
    </>
  );
}
