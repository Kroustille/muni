"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";

import type {
  OnThisDayCard as OnThisDayCardData,
  OnThisDayEntry,
} from "@/application/memories-growth/on-this-day";
import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import { Button } from "@/components/ui/Button";
import { getOnThisDayUseCases } from "@/composition/client";
import { t } from "@/i18n";
import { formatYearsAgoFr } from "@/i18n/format";
import { FavouriteMark, LinkChip, MoodPill, PlaceChip } from "./souvenir-chips";
import { linkKey } from "./souvenir-format";
import { useResolvedLinks } from "./use-souvenirs";

function entryHref(entry: OnThisDayEntry): string {
  return entry.kind === "souvenir" ? `/souvenirs/${entry.id}` : "/progression/realisations";
}

/** Reads today's card and follows souvenir, réalisation and preference changes. */
function useOnThisDayCard(): OnThisDayCardData | undefined {
  const [card, setCard] = useState<OnThisDayCardData | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getOnThisDayUseCases().then((useCases) => {
      if (cancelled) return;
      const refresh = () =>
        void useCases.loadCard().then((next) => {
          if (!cancelled) setCard(next);
        });
      unsubscribe = useCases.subscribe(refresh);
      refresh();
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);
  return card;
}

function MainEntry({
  entry,
  titleId,
  resolvedLinks,
}: {
  entry: OnThisDayEntry;
  titleId: string;
  resolvedLinks: Map<string, ResolvedSouvenirLink>;
}) {
  const souvenir = entry.kind === "souvenir" ? entry : null;
  const links = (souvenir?.links ?? [])
    .map((link) => resolvedLinks.get(linkKey(link)))
    .filter((row): row is ResolvedSouvenirLink => row !== undefined);
  const hasChips =
    souvenir !== null && (souvenir.mood !== null || souvenir.place !== null || links.length > 0);
  return (
    <>
      <Link
        href={entryHref(entry)}
        className="flex flex-col gap-1.5 rounded-control text-encre hover:underline"
        data-testid="on-this-day-entry"
      >
        <span className="flex items-start justify-between gap-2">
          <span
            id={titleId}
            className="font-display text-[1.125rem] leading-tight font-bold break-words"
          >
            {entry.title}
          </span>
          {souvenir?.favourite ? <FavouriteMark /> : null}
        </span>
        {entry.body ? (
          <span className="line-clamp-4 font-voice text-[0.9375rem] leading-[1.4] break-words whitespace-pre-line">
            {entry.body}
          </span>
        ) : null}
      </Link>
      {hasChips ? (
        <span className="flex flex-wrap gap-1.5">
          {souvenir.mood ? <MoodPill mood={souvenir.mood} /> : null}
          {souvenir.place ? <PlaceChip place={souvenir.place} /> : null}
          {links.map((row) => (
            <LinkChip key={linkKey(row.link)} resolved={row} />
          ))}
        </span>
      ) : null}
    </>
  );
}

/**
 * The card itself (aube motif, « Ce jour-là · il y a 1 an », the first entry in full, the
 * others as one-line links, « Masquer pour aujourd'hui »); nothing when `entries` is empty.
 */
export function OnThisDayCardView({
  entries,
  resolvedLinks,
  onDismiss,
}: {
  entries: readonly OnThisDayEntry[];
  resolvedLinks: Map<string, ResolvedSouvenirLink>;
  onDismiss: () => void;
}) {
  const surtitleId = useId();
  const titleId = useId();
  const main = entries[0];
  if (main === undefined) return null;
  const others = entries.slice(1);

  return (
    <section
      aria-labelledby={`${surtitleId} ${titleId}`}
      className="flex flex-col gap-2 rounded-[1.125rem] border border-[color-mix(in_srgb,var(--aube)_40%,var(--trait))] bg-[linear-gradient(160deg,var(--aube-pale),var(--carte)_70%)] p-4"
      data-testid="on-this-day-card"
    >
      <h2
        id={surtitleId}
        className="font-sans text-xs leading-none font-bold tracking-[0.07em] text-aube-texte uppercase"
        data-testid="on-this-day-surtitle"
      >
        {t("memories.onThisDay.surtitle").replace("{ago}", formatYearsAgoFr(main.yearsAgo))}
      </h2>
      <MainEntry entry={main} titleId={titleId} resolvedLinks={resolvedLinks} />
      {others.length > 0 ? (
        <div className="mt-1 flex flex-col gap-1 border-t border-trait pt-2">
          <h3 className="sr-only">{t("memories.onThisDay.more")}</h3>
          <ul className="flex flex-col">
            {others.map((entry) => (
              <li key={`${entry.kind}-${entry.id}`}>
                <Link
                  href={entryHref(entry)}
                  className="flex min-h-11 items-baseline gap-2 rounded-control py-1 text-encre hover:underline"
                  data-testid="on-this-day-other"
                >
                  <span className="shrink-0 text-xs font-bold tracking-[0.04em] text-aube-texte uppercase">
                    {formatYearsAgoFr(entry.yearsAgo)}
                  </span>
                  <span className="min-w-0 truncate text-[0.9375rem] font-semibold">
                    {entry.title}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="-mr-2 -mb-2 flex justify-end">
        <Button variant="quiet" size="sm" onClick={onDismiss} data-testid="on-this-day-dismiss">
          {t("memories.onThisDay.dismiss")}
        </Button>
      </div>
    </section>
  );
}

/**
 * Ce jour-là (015 US4, 016 Aujourd'hui block 4): up to three souvenirs or réalisations from
 * this day in previous years, the most loved first. Loads its own data and renders nothing
 * while loading, when there is nothing, when dismissed today or switched off in Réglages.
 */
export function OnThisDayCard() {
  const card = useOnThisDayCard();
  const [hidden, setHidden] = useState(false);
  const entries = card?.entries ?? [];
  const main = entries[0];
  const resolvedLinks = useResolvedLinks(main?.kind === "souvenir" ? main.links : []);
  if (hidden) return null;

  const dismiss = () => {
    setHidden(true);
    void getOnThisDayUseCases().then((useCases) => useCases.dismissForToday());
  };

  return <OnThisDayCardView entries={entries} resolvedLinks={resolvedLinks} onDismiss={dismiss} />;
}
