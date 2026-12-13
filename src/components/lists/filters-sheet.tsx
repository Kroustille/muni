"use client";

import type { ReactNode } from "react";
import {
  EMPTY_LIST_FILTERS,
  activeFilterCount,
  filterOptionsFor,
  type ListFilters,
} from "@/application/lists/list-view";
import { compareByName } from "@/application/people-places/people-places-use-cases";
import { usePersonNames } from "@/components/people-places/use-person-names";
import { recommendedByLabel } from "@/components/fields/labels";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { SegmentedTabList } from "@/components/ui/SegmentedTabs";
import { Sheet } from "@/components/ui/Sheet";
import { BOOK_MOODS, BOOK_PACES, MEDIA_KINDS, type Item, type ItemType } from "@/domain/item";
import type { ListSortField, ListSortOrder } from "@/domain/list-sort";
import { t, type MessageKey } from "@/i18n";

export type FiltersSheetProps = {
  open: boolean;
  onClose: () => void;
  itemType: ItemType;
  /** Every item of the list, to offer its tags and series/sagas. */
  items: readonly Item[];
  value: ListFilters;
  onChange: (value: ListFilters) => void;
};

const SORT_FIELD_KEY: Record<ListSortField, MessageKey> = {
  date: "list.sort.field.date",
  rating: "list.sort.field.rating",
};

const SORT_ORDER_KEY: Record<ListSortOrder, MessageKey> = {
  desc: "list.sort.order.desc",
  asc: "list.sort.order.asc",
};

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-[0.8125rem] font-semibold text-encre">{label}</legend>
      {children}
    </fieldset>
  );
}

function Chips({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/**
 * « Filtres » sheet (016 FR-027): sort and order, the list's discovery filters (ambiance,
 * rythme, film or série), tags, series/sagas and books on loan. Choices apply as they are made;
 * « Voir les résultats » closes the sheet.
 */
export function FiltersSheet({
  open,
  onClose,
  itemType,
  items,
  value,
  onChange,
}: FiltersSheetProps) {
  const options = filterOptionsFor(itemType, items);
  // 017: « Conseillé par » chips, people in French order (names from the people directory).
  const nameOf = usePersonNames();
  const recommenders = options.recommenders
    .flatMap((id) => {
      const name = nameOf(id);
      return name === undefined ? [] : [{ id, name }];
    })
    .sort(compareByName);
  const set = (patch: Partial<ListFilters>) => onChange({ ...value, ...patch });
  const toggleTag = (tag: string) =>
    set({
      tags: value.tags.includes(tag)
        ? value.tags.filter((entry) => entry !== tag)
        : [...value.tags, tag],
    });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("list.filters")}
      testId="list-filters-sheet"
      footer={
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="quiet"
            disabled={activeFilterCount(value) === 0}
            onClick={() => onChange(EMPTY_LIST_FILTERS)}
          >
            {t("list.filters.reset")}
          </Button>
          <Button onClick={onClose}>{t("list.filters.apply")}</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5 pt-1 pb-2">
        {options.sortFields.length > 1 ? (
          <Section label={t("list.sort.by")}>
            <SegmentedTabList
              label={t("list.sort.by")}
              value={value.sort.field}
              onChange={(field) => set({ sort: { ...value.sort, field } })}
              options={options.sortFields.map((field) => ({
                value: field,
                label: t(SORT_FIELD_KEY[field]),
              }))}
            />
          </Section>
        ) : null}
        <Section label={t("list.sort.direction")}>
          <SegmentedTabList
            label={t("list.sort.direction")}
            value={value.sort.order}
            onChange={(order) => set({ sort: { ...value.sort, order } })}
            options={(["desc", "asc"] as const).map((order) => ({
              value: order,
              label: t(SORT_ORDER_KEY[order]),
            }))}
          />
        </Section>
        {options.mediaKind ? (
          <Section label={t("field.mediaKind")}>
            <Chips>
              {MEDIA_KINDS.map((kind) => (
                <FilterChip
                  key={kind}
                  selected={value.mediaKind === kind}
                  onClick={() => set({ mediaKind: value.mediaKind === kind ? null : kind })}
                >
                  {t(`movies.mediaKind.${kind}` as MessageKey)}
                </FilterChip>
              ))}
            </Chips>
          </Section>
        ) : null}
        {options.discovery ? (
          <>
            <Section label={t("books.discovery.mood")}>
              <Chips>
                {BOOK_MOODS.map((mood) => (
                  <FilterChip
                    key={mood}
                    selected={value.mood === mood}
                    onClick={() => set({ mood: value.mood === mood ? null : mood })}
                  >
                    {t(`books.mood.${mood}` as MessageKey)}
                  </FilterChip>
                ))}
              </Chips>
            </Section>
            <Section label={t("books.discovery.pace")}>
              <Chips>
                {BOOK_PACES.map((pace) => (
                  <FilterChip
                    key={pace}
                    selected={value.pace === pace}
                    onClick={() => set({ pace: value.pace === pace ? null : pace })}
                  >
                    {t(`books.pace.${pace}` as MessageKey)}
                  </FilterChip>
                ))}
              </Chips>
            </Section>
          </>
        ) : null}
        {options.tags.length > 0 ? (
          <Section label={t("books.tags")}>
            <Chips>
              {options.tags.map((tag) => (
                <FilterChip
                  key={tag}
                  selected={value.tags.includes(tag)}
                  onClick={() => toggleTag(tag)}
                >
                  {tag}
                </FilterChip>
              ))}
            </Chips>
          </Section>
        ) : null}
        {options.collections.length > 0 ? (
          <Section
            label={t(itemType === "movie" ? "movies.filter.franchise" : "books.filter.series")}
          >
            <Chips>
              {options.collections.map((name) => (
                <FilterChip
                  key={name}
                  selected={value.collection === name}
                  onClick={() => set({ collection: value.collection === name ? null : name })}
                >
                  {name}
                </FilterChip>
              ))}
            </Chips>
          </Section>
        ) : null}
        {recommenders.length > 0 ? (
          <Section label={recommendedByLabel()}>
            <Chips>
              {recommenders.map((person) => (
                <FilterChip
                  key={person.id}
                  selected={value.recommenderId === person.id}
                  onClick={() =>
                    set({ recommenderId: value.recommenderId === person.id ? null : person.id })
                  }
                  data-testid="list-filter-recommender"
                >
                  {person.name}
                </FilterChip>
              ))}
            </Chips>
          </Section>
        ) : null}
        {options.loans ? (
          <Section label={t("books.loan.title")}>
            <Chips>
              <FilterChip
                selected={value.loanedOnly}
                onClick={() => set({ loanedOnly: !value.loanedOnly })}
              >
                {t("list.filters.loaned")}
              </FilterChip>
            </Chips>
          </Section>
        ) : null}
      </div>
    </Sheet>
  );
}
