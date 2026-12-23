"use client";

import { Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { hrefForRef } from "@/components/links/link-visual";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { getItemUseCases } from "@/composition/client";
import type { Item } from "@/domain/item";
import { filterItemsForListLocalSearch } from "@/domain/list-local-search";
import { t } from "@/i18n";

import { createTrackPicks } from "./composition-track-picks";
import { formatTrackLabel } from "./track-link-picker";

const FIELD = "linkedTrackIds";
/** Results shown at once: the search narrows them. */
const SHOWN = 20;

/** The library's tracks, read again each time the sheet opens. */
export function useLibraryTracks(sheetOpen: boolean): Item[] | null {
  const [tracks, setTracks] = useState<Item[] | null>(null);
  useEffect(() => {
    let gone = false;
    void getItemUseCases()
      .then((items) => items.listItems("music_track"))
      .then((rows) => {
        if (!gone) setTracks(rows);
      });
    return () => {
      gone = true;
    };
  }, [sheetOpen]);
  return tracks;
}

/** « Pistes liées » in « Rangement »: each opens its page; « Changer » opens the sheet. */
export function LinkedTracks({
  ids,
  tracks,
  onChange,
}: {
  ids: readonly string[];
  tracks: readonly Item[];
  onChange(): void;
}) {
  return (
    <div className="flex flex-col items-start" data-field={FIELD} data-pattern="people">
      <ul className="flex w-full flex-col" data-testid="composition-tracks">
        {ids.map((id) => {
          const track = tracks.find((row) => row.id === id);
          return (
            <li key={id} className="flex min-h-11 items-center">
              {track === undefined ? (
                <span className="text-sourdine">{formatTrackLabel(undefined)}</span>
              ) : (
                <Link
                  href={hrefForRef({ kind: "item", id })}
                  className="flex min-h-11 min-w-0 items-center [overflow-wrap:anywhere] text-plume hover:underline"
                >
                  {formatTrackLabel(track)}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      <Button
        variant="quiet"
        size="sm"
        className="-ml-3"
        data-testid="edit-change"
        onClick={onChange}
      >
        <span>
          {t("edit.change")}
          <span className="sr-only"> {t("musicPractice.composition.edit.name.tracks")}</span>
        </span>
      </Button>
    </div>
  );
}

/** The tracks this piece is like, or uses: a tap links one or lets it go, saved at once. */
export function TracksSheet({
  compositionId,
  ids,
  tracks,
  open,
  onClose,
}: {
  compositionId: string;
  ids: readonly string[];
  tracks: readonly Item[];
  open: boolean;
  onClose(): void;
}) {
  const { apply, show } = useDirectEdit();
  const [picks] = useState(() => createTrackPicks({ compositionId, apply, show }));
  const focus = useSheetFocus(FIELD, ids.length > 0);
  // The page left with the sheet open is one more way of closing it.
  useEffect(() => () => void picks.closed(), [picks]);

  if (!open) return null;
  return (
    <OpenTracksSheet
      ids={ids}
      tracks={tracks}
      onPick={picks.pick}
      onClose={() => {
        onClose();
        focus.closed();
        void picks.closed();
      }}
    />
  );
}

function OpenTracksSheet({
  ids,
  tracks,
  onPick,
  onClose,
}: {
  ids: readonly string[];
  tracks: readonly Item[];
  onPick(trackId: string, linked: boolean): Promise<void>;
  onClose(): void;
}) {
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(false);
  const last = useRef<Promise<boolean>>(Promise.resolve(true));

  const toggle = (id: string) => {
    setFailed(false);
    last.current = onPick(id, !ids.includes(id)).then(
      () => true,
      () => {
        setFailed(true);
        return false;
      },
    );
  };
  /** Closed once everything is written; it stays when a write failed. */
  const close = async () => {
    if (await last.current) onClose();
    else last.current = Promise.resolve(true);
  };
  const found = filterItemsForListLocalSearch(tracks, query).slice(0, SHOWN);

  return (
    <Sheet
      open
      onClose={() => void close()}
      title={t("musicPractice.linkedTracks")}
      testId="composition-tracks-sheet"
    >
      <div className="flex flex-col gap-3 pt-1 pb-2">
        <TextField
          type="search"
          label={t("musicPractice.trackLink.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          className="text-base"
          data-testid="composition-tracks-search"
        />
        <p className="text-sm text-sourdine">{t("musicPractice.trackLink.helper")}</p>
        {failed ? (
          <p role="alert" className="text-sm font-medium text-erreur">
            {t("edit.failed")}
          </p>
        ) : null}
        {ids.length === 0 ? null : (
          <ul className="flex flex-wrap gap-2" aria-label={t("musicPractice.linkedTracks")}>
            {ids.map((id) => {
              const label = formatTrackLabel(tracks.find((row) => row.id === id));
              return (
                <li key={id} className="max-w-full">
                  <button
                    type="button"
                    onClick={() => toggle(id)}
                    aria-label={t("links.picker.remove", { title: label })}
                    data-testid="composition-track-selected"
                    className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-[1.375rem] border border-plume bg-plume-pale py-1.5 pr-2 pl-3.5 text-left text-sm font-semibold text-plume"
                  >
                    <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
                    <X className="size-4 shrink-0" strokeWidth={2} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {found.length === 0 ? (
          <p className="py-2 text-sm text-sourdine">{t("musicPractice.trackLink.none")}</p>
        ) : (
          <ul className="flex flex-col">
            {found.map((track) => {
              const linked = ids.includes(track.id);
              return (
                <li key={track.id} className="border-t border-trait first:border-t-0">
                  <button
                    type="button"
                    aria-pressed={linked}
                    onClick={() => toggle(track.id)}
                    data-testid={`composition-track-${track.id}`}
                    className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_1.5rem] items-center gap-3 py-2 text-left"
                  >
                    <span className="flex min-w-0 flex-col [overflow-wrap:anywhere] hyphens-auto">
                      <span className="text-[0.9375rem] leading-snug font-semibold">
                        {track.title}
                      </span>
                      {track.artist ? (
                        <span className="text-[0.8125rem] text-sourdine">{track.artist}</span>
                      ) : null}
                    </span>
                    <span
                      aria-hidden
                      className={`flex size-6 items-center justify-center rounded-full border ${
                        linked ? "border-plume bg-plume text-carte" : "border-controle"
                      }`}
                    >
                      {linked ? <Check className="size-4" strokeWidth={2.4} /> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
