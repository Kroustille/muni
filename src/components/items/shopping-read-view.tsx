"use client";

import { precisionEdit } from "@/application/direct-edit/shopping-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { itemEdit } from "@/application/direct-edit/work-edits";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { fieldLabelClasses } from "@/components/ui/field-styles";
import type { Item } from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { shoppingQuantityOf } from "@/domain/shopping/item-quantity";
import { t } from "@/i18n";

import type { DirectPageProps } from "./direct-page";
import { HERO_TITLE_CLASS, HeroChips, HeroCover, ItemHero } from "./item-hero";
import { InCartButton, ItemQuickActions } from "./item-quick-actions";
import { itemDomain, statusChipLabel } from "./item-read-model";
import { ShoppingQuantityFiche } from "./shopping-quantity-fiche";

/** A shopping line's page: read, and edited where it is read (028 stage 3). */
export function ShoppingReadView(props: DirectPageProps) {
  return (
    <DirectEditScope
      key={props.item.id}
      owner={{ kind: "item", id: props.item.id }}
      onSaved={props.onReload}
    >
      <ShoppingPage {...props} />
    </DirectEditScope>
  );
}

function ShoppingPage({ item, headingLevel, onDelete }: DirectPageProps) {
  const { open, save } = useDirectEdit();
  const { id, checked } = item;
  const { note } = shoppingQuantityOf(item);
  const precision = t("shopping.precision.label");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <ShoppingHeader item={item} headingLevel={headingLevel} />
        <EditHint />
      </div>

      <ItemQuickActions>
        <ShoppingQuantityFiche item={item} />
        <Precision id={id} note={note} label={precision} />
        <AddLine
          fields={
            note === null
              ? [
                  {
                    field: "quantityNote",
                    label: precision,
                    name: precision.toLocaleLowerCase("fr"),
                    onOpen: () => open("quantityNote"),
                  },
                ]
              : []
          }
        />
        {/* The same button takes it out again, so no toast (FR-022). */}
        <div className="flex w-fit" data-field="inBasket" data-pattern="toggle">
          <InCartButton
            checked={checked}
            onToggle={() =>
              void save(
                itemEdit(id, () => ({ checked: !checked })),
                null,
              )
            }
          />
        </div>
      </ItemQuickActions>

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
    </div>
  );
}

function ShoppingHeader({ item, headingLevel }: { item: Item; headingLevel: 1 | 2 }) {
  const { id, title, type } = item;
  const status = statusChipLabel(item, {
    todayKey: localCalendarDate(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  return (
    <ItemHero cover={<HeroCover type={type} title={title} src={null} className="self-start" />}>
      <div className="w-full">
        <DirectText
          field="title"
          name={t("edit.name.name")}
          as={headingLevel === 1 ? "h1" : "h2"}
          value={title}
          rules={TEXT_RULES.item.title!}
          className={HERO_TITLE_CLASS}
          edit={(value) => itemEdit(id, () => ({ title: value ?? "" }))}
          messages={{
            changed: t("edit.saved.name"),
            blank: t("edit.nameBack"),
            tooLong: t("validation.titleTooLong"),
          }}
        />
        <UnfinishedOffer field="title" />
      </div>
      <HeroChips domain={itemDomain(item)} status={status} notOwned={false} />
    </ItemHero>
  );
}

/** « bio », under its label as soon as there is a word, or a cursor. */
function Precision({ id, note, label }: { id: string; note: string | null; label: string }) {
  return (
    <>
      {/* Always mounted: typed words stay on screen until they are read back. */}
      <div className="flex flex-col gap-2 not-has-[[data-field]]:hidden">
        <p className={fieldLabelClasses()}>{label}</p>
        <DirectText
          field="quantityNote"
          name={t("edit.name.quantityNote")}
          value={note}
          rules={TEXT_RULES.item.quantityNote!}
          className="text-base"
          placeholder={t("shopping.precision.placeholder")}
          edit={(value) => precisionEdit(id, value)}
          messages={{
            changed: t("edit.saved.quantityNote"),
            added: t("edit.added.quantityNote"),
            removed: t("edit.removed.quantityNote"),
            tooLong: t("shopping.precision.tooLong"),
          }}
        />
      </div>
      <UnfinishedOffer field="quantityNote" />
    </>
  );
}
