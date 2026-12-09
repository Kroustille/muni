"use client";

import { Check } from "lucide-react";
import {
  computeNextEpisode,
  episodeKeysForDisplay,
  toggleEpisodeWatched,
} from "@/application/movies/episode-progress";
import type { Item, ItemPatch } from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { Button } from "@/components/ui/Button";
import { filterChipClasses } from "@/components/ui/chip-styles";
import { t } from "@/i18n";

export type EpisodesProps = {
  item: Item;
  onSave: (patch: ItemPatch) => Promise<Item>;
};

function episodePatch(item: Item, key: string): ItemPatch {
  const updated = toggleEpisodeWatched(item, key, localCalendarDate());
  return { episodeProgress: updated.episodeProgress, nextEpisodeKey: updated.nextEpisodeKey };
}

export function nextEpisodeOf(item: Item): string | null {
  return item.nextEpisodeKey ?? computeNextEpisode(item.episodeProgress);
}

/** « Marquer S2E3 vu »: the series quick action of read mode (FR-033). */
export function NextEpisodeAction({ item, onSave }: EpisodesProps) {
  const next = nextEpisodeOf(item);
  if (next === null) return null;
  return (
    <Button
      variant="secondary"
      className="self-start"
      data-testid="detail-next-episode"
      onClick={() => void onSave(episodePatch(item, next))}
    >
      <Check className="size-4" strokeWidth={2} aria-hidden />
      {t("detail.episode.mark").replace("{episode}", next)}
    </Button>
  );
}

/** Episode grid of a series; each chip toggles « vu ». */
export function ItemEpisodes({ item, onSave }: EpisodesProps) {
  const keys = episodeKeysForDisplay(item.episodeProgress, item.nextEpisodeKey);
  const next = nextEpisodeOf(item);
  return (
    <section aria-labelledby="detail-episodes" className="flex flex-col gap-2">
      <h2 id="detail-episodes" className="surtitre">
        {t("movies.episodes.title")}
      </h2>
      {next ? (
        <p className="text-sm text-sourdine" data-testid="next-episode-banner">
          {t("movies.episodes.next")} : {next}
        </p>
      ) : null}
      <ul className="flex flex-wrap gap-2">
        {keys.map((key) => {
          const watched = Boolean(item.episodeProgress?.[key]?.watchedAt);
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={watched}
                className={filterChipClasses(watched, "tabular-nums")}
                onClick={() => void onSave(episodePatch(item, key))}
              >
                {watched ? <Check className="size-3.5" strokeWidth={2.2} aria-hidden /> : null}
                {key}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
