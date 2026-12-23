"use client";

import { Music } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import type { Item } from "@/domain/item";
import { filterItemsForListLocalSearch } from "@/domain/list-local-search";
import { t } from "@/i18n";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { fieldClasses } from "@/components/ui/field-styles";
import { Sheet } from "@/components/ui/Sheet";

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
  /** In a sheet, which has the title. */
  untitled?: boolean;
};

export function TrackLinkPicker({
  value,
  onChange,
  tracks,
  testId = "track-link-picker",
  untitled = false,
}: TrackLinkPickerProps) {
  const activeTracks = tracks.filter((row) => row.deletedAt === null);
  const linked = value !== null ? tracks.find((row) => row.id === value) : undefined;

  return (
    <div className="space-y-2" data-testid={testId}>
      {untitled ? null : (
        <p className="text-sm font-medium">{t("musicPractice.trackLink.title")}</p>
      )}
      <p className="text-xs text-sourdine">{t("musicPractice.trackLink.helper")}</p>
      {value !== null && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 rounded-control border border-trait bg-carte py-1 pl-3 text-sm">
          <span className="min-w-0 [overflow-wrap:anywhere]" data-testid={`${testId}-label`}>
            {formatTrackLabel(linked)}
          </span>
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
                className="min-h-11 w-full rounded-[0.6rem] px-3 py-1 text-left text-sm [overflow-wrap:anywhere] hover:bg-brume"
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

/** A linked track, which opens its page; « Changer » opens the sheet (028 FR-006). */
export function LinkedTrack({
  field,
  name,
  trackId,
  tracks,
  onChange,
}: {
  field: string;
  /** « la piste liée ». */
  name: string;
  trackId: string;
  tracks: readonly Item[];
  onChange(): void;
}) {
  const track = tracks.find(({ id, deletedAt }) => id === trackId && deletedAt === null);
  const label = formatTrackLabel(track);
  return (
    <div
      className="flex min-h-11 flex-wrap items-center gap-x-3 text-[0.9375rem]"
      data-field={field}
      data-pattern="people"
    >
      {track === undefined ? (
        <span className="text-sourdine">{label}</span>
      ) : (
        <Link
          href={`/items/${trackId}`}
          className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-control font-semibold text-plume hover:underline"
          data-testid="linked-track"
        >
          <Music aria-hidden className="size-4 shrink-0" strokeWidth={2} />
          <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
        </Link>
      )}
      <Button
        variant="quiet"
        size="sm"
        className="-ml-3"
        data-testid="edit-change"
        onClick={onChange}
      >
        <span>
          {t("edit.change")}
          <span className="sr-only"> {name}</span>
        </span>
      </Button>
    </div>
  );
}

/**
 * « Piste liée » (028 FR-013): a track, or « Retirer le lien », saves and closes. What is typed to
 * search is never saved. The sheet stays open, and says so, when the write fails.
 */
export function TrackLinkSheet({
  open,
  ...props
}: {
  open: boolean;
  value: string | null;
  tracks: Item[];
  /** Resolves once it is written. */
  onPick(trackId: string | null): Promise<void>;
  onClose(): void;
}) {
  return open ? <OpenTrackSheet {...props} /> : null;
}

function OpenTrackSheet({
  value,
  tracks,
  onPick,
  onClose,
}: Omit<Parameters<typeof TrackLinkSheet>[0], "open">) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  /** One choice at a time: a second tap does nothing. */
  const pick = async (trackId: string | null) => {
    if (busy.current) return;
    busy.current = true;
    setFailed(false);
    try {
      await onPick(trackId);
      onClose();
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("musicPractice.track.label")}
      testId="track-sheet"
      initialFocusRef={bodyRef}
    >
      <div ref={bodyRef} tabIndex={-1} className="flex flex-col gap-2 pt-1 pb-2 outline-none">
        <TrackLinkPicker
          untitled
          value={value}
          tracks={tracks}
          onChange={(trackId) => void pick(trackId)}
          testId="track-sheet-picker"
        />
        {failed ? (
          <p role="alert" className="text-sm font-medium text-erreur">
            {t("edit.failed")}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
