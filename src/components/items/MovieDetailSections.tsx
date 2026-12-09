"use client";

import { allowedMovieStatuses } from "@/application/movies/movie-status-rules";
import type { Item, MovieStatus } from "@/domain/item";
import { MultilineField, type MovieFieldValues } from "@/components/fields";
import { TagChipEditor } from "@/components/books/tag-chip-editor";
import {
  MovieDiscoveryFields,
  type MovieDiscoveryFieldValues,
} from "@/components/movies/movie-discovery-fields";
import { MovieReleaseReminder } from "@/components/movies/movie-release-reminder";
import { RecommendedByInput } from "@/components/RecommendedByInput";
import { StarRating } from "@/components/StarRating";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t, type MessageKey } from "@/i18n";
import { FormSection } from "./form-section";
import type { FieldValues } from "./item-detail-shared";

export type MovieDetailSectionsProps = {
  movieItem: Item & { type: "movie" };
  values: FieldValues;
  discoveryValues: MovieDiscoveryFieldValues;
  onValuesChange: (next: FieldValues) => void;
  onDiscoveryChange: (next: MovieDiscoveryFieldValues) => void;
  tagSuggestions?: readonly string[];
  titleError?: string;
  onClearTitleError: () => void;
};

/** Film / series edit form, grouped: L'essentiel · Ton visionnage · Rangement. */
export function MovieDetailSections({
  movieItem,
  values,
  discoveryValues,
  onValuesChange,
  onDiscoveryChange,
  tagSuggestions = [],
  titleError,
  onClearTitleError,
}: MovieDetailSectionsProps) {
  const movie = values as MovieFieldValues;
  const change = (next: Partial<MovieFieldValues>) => onValuesChange({ ...movie, ...next });
  const statusOptions = allowedMovieStatuses(movieItem.mediaKind).map((value) => ({
    value,
    label: t(`status.${value}` as MessageKey),
  }));

  return (
    <>
      <FormSection title={t("detail.section.essentials")}>
        <TextField
          label={t("field.title")}
          value={movie.title}
          onChange={(event) => {
            change({ title: event.target.value });
            onClearTitleError();
          }}
          error={titleError}
          autoComplete="off"
        />
      </FormSection>

      <FormSection title={t("detail.section.watching")}>
        <Select
          label={t("field.status")}
          options={statusOptions}
          value={movie.status}
          onChange={(event) => {
            const status = event.target.value as MovieStatus;
            change({
              status,
              watchedAt:
                status !== "watched"
                  ? ""
                  : movie.watchedAt.trim() === ""
                    ? localCalendarDate()
                    : movie.watchedAt,
            });
          }}
        />
        {movie.status === "watched" ? (
          <>
            <TextField
              label={t("movies.watchedAt")}
              type="date"
              value={movie.watchedAt}
              onChange={(event) => change({ watchedAt: event.target.value })}
              autoComplete="off"
            />
            <div className="flex flex-col gap-1">
              <span className="text-sm text-muted">{t("field.rating")}</span>
              <StarRating value={movie.rating} onChange={(rating) => change({ rating })} />
            </div>
          </>
        ) : null}
        <MultilineField
          label={t("field.notes")}
          value={movie.notes}
          onChange={(event) => change({ notes: event.target.value })}
          className="font-voice text-[1.0625rem]"
        />
        {movieItem.mediaKind === "series" ? (
          <MovieReleaseReminder movieItemId={movieItem.id} title={movieItem.title} />
        ) : null}
      </FormSection>

      <FormSection title={t("detail.section.shelving")}>
        <TagChipEditor
          tags={movie.tags}
          suggestions={tagSuggestions}
          onChange={(tags) => change({ tags })}
        />
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
          <TextField
            label={t("movies.franchise.name")}
            value={movie.franchiseName}
            onChange={(event) => change({ franchiseName: event.target.value })}
            autoComplete="off"
          />
          <TextField
            label={t("movies.franchise.order")}
            value={movie.franchiseOrder}
            onChange={(event) => change({ franchiseOrder: event.target.value })}
            inputMode="numeric"
            autoComplete="off"
          />
        </div>
        <MovieDiscoveryFields values={discoveryValues} onChange={onDiscoveryChange} />
        <RecommendedByInput
          value={movie.recommendedBy}
          onChange={(recommendedBy) => change({ recommendedBy })}
        />
      </FormSection>
    </>
  );
}
