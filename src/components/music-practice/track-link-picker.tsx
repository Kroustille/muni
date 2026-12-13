"use client";

import { useState } from "react";

import type { Item } from "@/domain/item";
import { filterItemsForListLocalSearch } from "@/domain/list-local-search";
import { t } from "@/i18n";
import { buttonClasses } from "@/components/ui/button-styles";
import { fieldClasses } from "@/components/ui/field-styles";

export function formatTrackLabel(track: Item | undefined): string {
  if (track === undefined || track.deletedAt !== null) {
    return t("musicPractice.trackLink.orphan");
  }
  const artist = track.artist?.trim();
  if (artist) return `${track.title} — ${artist}`;
  return track.title;
}

export type TrackLinkPickerProps = {
  value: string | null;
  onChange: (trackId: string | null) => void;
  tracks: Item[];
  testId?: string;
};

export function TrackLinkPicker({
  value,
  onChange,
  tracks,
  testId = "track-link-picker",
}: TrackLinkPickerProps) {
  const activeTracks = tracks.filter((row) => row.deletedAt === null);
  const linked = value !== null ? tracks.find((row) => row.id === value) : undefined;

  return (
    <div className="space-y-2" data-testid={testId}>
      <p className="text-sm font-medium">{t("musicPractice.trackLink.title")}</p>
      <p className="text-xs text-sourdine">{t("musicPractice.trackLink.helper")}</p>
      {value !== null && (
        <div className="flex items-center justify-between gap-2 rounded-control border border-trait bg-carte py-1 pl-3 text-sm">
          <span data-testid={`${testId}-label`}>{formatTrackLabel(linked)}</span>
          <button
            type="button"
            className={buttonClasses({ variant: "quiet", size: "sm" })}
            onClick={() => onChange(null)}
            data-testid={`${testId}-clear`}
          >
            {t("musicPractice.trackLink.clear")}
          </button>
        </div>
      )}
      <label className="block text-xs text-sourdine">{t("musicPractice.trackLink.search")}</label>
      <TrackSearchList tracks={activeTracks} onPick={(id) => onChange(id)} excludeId={value} />
    </div>
  );
}

function TrackSearchList({
  tracks,
  onPick,
  excludeId,
}: {
  tracks: Item[];
  onPick: (id: string) => void;
  excludeId: string | null;
}) {
  const [query, setQuery] = useState("");
  const filtered = filterItemsForListLocalSearch(tracks, query).filter(
    (row) => row.id !== excludeId,
  );

  return (
    <>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={t("musicPractice.trackLink.search")}
        className={fieldClasses({ className: "w-full" })}
        data-testid="track-link-search"
      />
      <ul className="max-h-48 overflow-y-auto rounded-control border border-trait bg-carte p-1">
        {filtered.length === 0 ? (
          <li className="px-3 py-2 text-sm text-sourdine">{t("musicPractice.trackLink.none")}</li>
        ) : (
          filtered.slice(0, 20).map((track) => (
            <li key={track.id}>
              <button
                type="button"
                className="min-h-11 w-full rounded-[0.6rem] px-3 text-left text-sm hover:bg-brume"
                onClick={() => onPick(track.id)}
                data-testid={`track-link-option-${track.id}`}
              >
                {formatTrackLabel(track)}
              </button>
            </li>
          ))
        )}
      </ul>
    </>
  );
}
