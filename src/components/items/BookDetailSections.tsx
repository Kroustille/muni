"use client";

import { pagesReadApplicable } from "@/application/books/book-pause-lending";
import { statusesFor, type BookStatus, type Item, type ItemPatch } from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";
import type { BookFieldValues } from "@/components/fields";
import { MultilineField } from "@/components/fields";
import { BookEditionsSection } from "@/components/books/book-editions-section";
import {
  BookDiscoveryFields,
  emptyBookDiscoveryFieldValues,
  itemToBookDiscoveryValues,
  type BookDiscoveryFieldValues,
} from "@/components/books/book-discovery-fields";
import { NotOwnedSwitch } from "@/components/books/not-owned-switch";
import { TagChipEditor } from "@/components/books/tag-chip-editor";
import { RecommenderField } from "@/components/fields/recommender-field";
import { PersonField } from "@/components/people-places/person-field";
import { StarRating } from "@/components/StarRating";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { t, type MessageKey } from "@/i18n";
import { FinishDateChoice } from "./finish-date-choice";
import { FormSection } from "./form-section";
import { bookLoanReturnPatch, clearBookLoanInValues, type FieldValues } from "./item-detail-shared";

export type BookDetailSectionsProps = {
  item: Item & { type: "book" };
  values: FieldValues;
  discoveryValues: BookDiscoveryFieldValues;
  onValuesChange: (next: FieldValues) => void;
  onDiscoveryChange: (next: BookDiscoveryFieldValues) => void;
  /** Immediate single-field write (loan return), outside the form's Enregistrer. */
  onSave: (patch: ItemPatch) => Promise<Item>;
  /** Called after a write to another book (editions), so the page can re-read the item. */
  onLibraryChange?: () => void;
  /** The loan return was saved: the form treats the cleared loan as its new baseline. */
  onLoanReturned?: (next: FieldValues) => void;
  tagSuggestions?: readonly string[];
  titleError?: string;
  pagesReadError?: string;
  loanError?: string;
  onClearTitleError: () => void;
  onClearPagesReadError: () => void;
  onClearLoanError: () => void;
};

const statusOptions = statusesFor("book").map((value) => ({
  value,
  label: t(`status.${value}` as MessageKey),
}));

/** Book edit form, grouped: L'essentiel · Ta lecture · Rangement · Prêt · Éditions. */
export function BookDetailSections({
  item,
  values,
  discoveryValues,
  onValuesChange,
  onDiscoveryChange,
  onSave,
  onLibraryChange,
  onLoanReturned,
  tagSuggestions = [],
  titleError,
  pagesReadError,
  loanError,
  onClearTitleError,
  onClearPagesReadError,
  onClearLoanError,
}: BookDetailSectionsProps) {
  const book = values as BookFieldValues;
  const change = (next: Partial<BookFieldValues>) => onValuesChange({ ...book, ...next });

  return (
    <>
      <FormSection title={t("detail.section.essentials")}>
        <TextField
          label={t("field.title")}
          value={book.title}
          onChange={(event) => {
            change({ title: event.target.value });
            onClearTitleError();
          }}
          error={titleError}
          autoComplete="off"
        />
        <TextField
          label={t("field.author")}
          value={book.author}
          onChange={(event) => change({ author: event.target.value })}
          autoComplete="off"
        />
        <RecommenderField
          value={book.recommendedBy}
          onChange={(recommendedBy) => change({ recommendedBy })}
        />
        <NotOwnedSwitch
          checked={book.notOwned === true}
          onChange={(notOwned) => change({ notOwned })}
        />
      </FormSection>

      <FormSection title={t("detail.section.reading")}>
        <Select
          label={t("field.status")}
          options={statusOptions}
          value={book.status}
          onChange={(event) => {
            const status = event.target.value as BookStatus;
            change({
              status,
              pagesRead: pagesReadApplicable(status) ? book.pagesRead : "",
              finish: status === "read" ? (book.finish ?? { kind: "today" }) : null,
            });
            onClearPagesReadError();
          }}
        />
        {pagesReadApplicable(book.status) ? (
          <TextField
            label={t("books.pagesRead")}
            value={book.pagesRead}
            onChange={(event) => {
              change({ pagesRead: event.target.value });
              onClearPagesReadError();
            }}
            error={pagesReadError}
            inputMode="numeric"
            autoComplete="off"
          />
        ) : null}
        {book.status === "read" ? (
          <>
            <FinishDateChoice
              type="book"
              value={book.finish ?? null}
              todayKey={localCalendarDate()}
              onChange={(finish) => change({ finish })}
            />
            <div className="flex flex-col gap-1">
              <span className="text-sm text-sourdine">{t("field.rating")}</span>
              <StarRating value={book.rating} onChange={(rating) => change({ rating })} />
            </div>
          </>
        ) : null}
        <MultilineField
          label={t("field.notes")}
          value={book.notes}
          onChange={(event) => change({ notes: event.target.value })}
          className="font-voice text-[1.0625rem]"
        />
      </FormSection>

      <FormSection title={t("detail.section.shelving")}>
        <TagChipEditor
          tags={book.tags}
          suggestions={tagSuggestions}
          onChange={(tags) => change({ tags })}
        />
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
          <TextField
            label={t("books.series.name")}
            value={book.seriesName}
            onChange={(event) => change({ seriesName: event.target.value })}
            autoComplete="off"
          />
          <TextField
            label={t("books.series.position")}
            value={book.seriesPosition}
            onChange={(event) => change({ seriesPosition: event.target.value })}
            inputMode="numeric"
            autoComplete="off"
          />
        </div>
        <BookDiscoveryFields values={discoveryValues} onChange={onDiscoveryChange} />
      </FormSection>

      <FormSection title={t("books.loan.title")}>
        <PersonField
          label={t("books.loan.to")}
          value={book.loanedTo}
          onChange={(loanedTo) => {
            change({ loanedTo });
            onClearLoanError();
          }}
          error={loanError}
          testId="book-loaned-to"
        />
        <TextField
          label={t("books.loan.since")}
          type="date"
          value={book.loanedAt}
          onChange={(event) => {
            change({ loanedAt: event.target.value });
            onClearLoanError();
          }}
          autoComplete="off"
        />
        {item.loanedTo !== null || item.loanedToPersonId !== null ? (
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            onClick={() => {
              const cleared = clearBookLoanInValues(book);
              onValuesChange(cleared);
              void onSave(bookLoanReturnPatch()).then(() => onLoanReturned?.(cleared));
            }}
          >
            {t("books.loan.return")}
          </Button>
        ) : null}
      </FormSection>

      <BookEditionsSection item={item} onChanged={onLibraryChange} />
    </>
  );
}

export { emptyBookDiscoveryFieldValues, itemToBookDiscoveryValues };
