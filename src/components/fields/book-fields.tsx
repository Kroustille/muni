"use client";

import type { CreateItemExtra } from "@/application/items";
import {
  EMPTY_PERSON_VALUE,
  type PersonFieldValue,
} from "@/application/people-places/person-field-value";
import {
  normalizePagesReadForStatus,
  pagesReadApplicable,
  parsePagesReadInput,
  validatePagesRead,
} from "@/application/books/book-pause-lending";
import { defaultStatus, statusesFor, type BookStatus } from "@/domain/item";
import type { FinishDateChoice } from "@/domain/item-finish";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { t, type MessageKey } from "@/i18n";

import { StarRating } from "@/components/StarRating";
import { RecommenderField } from "@/components/fields/recommender-field";
import { TagChipEditor } from "@/components/books/tag-chip-editor";
import { MultilineField } from "./multiline-field";

function ratingVisible(status: BookStatus): boolean {
  return status === "read";
}

export type BookFieldValues = {
  title: string;
  author: string;
  status: BookStatus;
  rating: number | null;
  /** « Conseillé par » (017: a person, resolved on save). */
  recommendedBy: PersonFieldValue;
  notes: string;
  tags: string[];
  seriesName: string;
  seriesPosition: string;
  pagesRead: string;
  /** « Prêté à » (017: a person, resolved on save). */
  loanedTo: PersonFieldValue;
  loanedAt: string;
  /** « Terminé quand ? » while Lu; null when unanswered (read before the question existed). */
  finish?: FinishDateChoice | null;
  /** « Pas encore chez moi » (018); absent leaves the stored mention as it is. */
  notOwned?: boolean;
};

export const emptyBookFieldValues = (): BookFieldValues => ({
  title: "",
  author: "",
  status: defaultStatus("book") as BookStatus,
  rating: null,
  recommendedBy: EMPTY_PERSON_VALUE,
  notes: "",
  tags: [],
  seriesName: "",
  seriesPosition: "",
  pagesRead: "",
  loanedTo: EMPTY_PERSON_VALUE,
  loanedAt: "",
});

export type BookFieldsProps = {
  values: BookFieldValues;
  onChange: (values: BookFieldValues) => void;
  titleError?: string;
  pagesReadError?: string;
  /** Read-only catalog metadata (N1). */
  pageCount?: number | null;
  tagSuggestions?: readonly string[];
};

function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

const statusOptions = statusesFor("book").map((value) => ({
  value,
  label: t(`status.${value}` as MessageKey),
}));

export function bookFieldValuesToExtra(values: BookFieldValues): CreateItemExtra {
  const extra: CreateItemExtra = { status: values.status };
  const author = optionalText(values.author);
  if (author) extra.author = author;
  const notes = optionalText(values.notes);
  if (notes) extra.notes = notes;
  if (ratingVisible(values.status) && values.rating !== null) {
    extra.rating = values.rating;
  }
  const tags = values.tags.map((tag) => tag.trim()).filter((tag) => tag !== "");
  extra.tags = tags.length === 0 ? null : tags;
  const seriesName = optionalText(values.seriesName);
  if (seriesName) extra.seriesName = seriesName;
  const positionRaw = values.seriesPosition.trim();
  if (positionRaw !== "") {
    const position = Number(positionRaw);
    if (!Number.isNaN(position)) extra.seriesPosition = position;
  }
  const pages = parsePagesReadInput(values.pagesRead);
  if (pagesReadApplicable(values.status) && pages !== null) {
    extra.pagesRead = pages;
  }
  return extra;
}

export function bookPagesReadFromValues(
  values: BookFieldValues,
  pageCount: number | null,
): { pagesRead: number | null; error?: string } {
  const parsed = parsePagesReadInput(values.pagesRead);
  if (values.pagesRead.trim() !== "" && parsed === null) {
    return { pagesRead: null, error: t("validation.pagesReadInvalid") };
  }
  const pagesRead = normalizePagesReadForStatus(values.status, parsed);
  const ruleError = validatePagesRead(values.status, pagesRead, pageCount);
  if (ruleError) {
    return { pagesRead, error: t("validation.pagesReadInvalid") };
  }
  return { pagesRead };
}

export function BookFields({
  values,
  onChange,
  titleError,
  pagesReadError,
  pageCount,
  tagSuggestions = [],
}: BookFieldsProps) {
  return (
    <div className="flex flex-col gap-4">
      {pageCount != null ? (
        <p className="text-sm text-sourdine">
          {t("field.pageCount")}: {pageCount}
        </p>
      ) : null}
      <TextField
        label={t("field.title")}
        value={values.title}
        onChange={(event) => onChange({ ...values, title: event.target.value })}
        error={titleError}
        autoComplete="off"
      />
      <TextField
        label={t("field.author")}
        value={values.author}
        onChange={(event) => onChange({ ...values, author: event.target.value })}
        autoComplete="off"
      />
      <Select
        label={t("field.status")}
        options={statusOptions}
        value={values.status}
        onChange={(event) => {
          const status = event.target.value as BookStatus;
          const next = { ...values, status };
          if (!pagesReadApplicable(status)) {
            next.pagesRead = "";
          }
          onChange(next);
        }}
      />
      {pagesReadApplicable(values.status) ? (
        <TextField
          label={t("books.pagesRead")}
          value={values.pagesRead}
          onChange={(event) => onChange({ ...values, pagesRead: event.target.value })}
          error={pagesReadError}
          inputMode="numeric"
          autoComplete="off"
        />
      ) : null}
      {ratingVisible(values.status) ? (
        <div className="flex flex-col gap-1">
          <span className="text-sm text-sourdine">{t("field.rating")}</span>
          <StarRating
            value={values.rating}
            onChange={(rating) => onChange({ ...values, rating })}
          />
        </div>
      ) : null}
      <RecommenderField
        value={values.recommendedBy}
        onChange={(recommendedBy) => onChange({ ...values, recommendedBy })}
      />
      <TagChipEditor
        tags={values.tags}
        suggestions={tagSuggestions}
        onChange={(tags) => onChange({ ...values, tags })}
      />
      <TextField
        label={t("books.series.name")}
        value={values.seriesName}
        onChange={(event) => onChange({ ...values, seriesName: event.target.value })}
        autoComplete="off"
      />
      <TextField
        label={t("books.series.position")}
        value={values.seriesPosition}
        onChange={(event) => onChange({ ...values, seriesPosition: event.target.value })}
        inputMode="numeric"
        autoComplete="off"
      />
      <MultilineField
        label={t("field.notes")}
        value={values.notes}
        onChange={(event) => onChange({ ...values, notes: event.target.value })}
      />
    </div>
  );
}
