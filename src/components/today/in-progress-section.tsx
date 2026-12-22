"use client";

import Link from "next/link";

import { coverPathFor } from "@/application/covers/cover-path";
import type { CompositionFocusCard } from "@/application/music-practice/composition-focus";
import type {
  InProgressBookCard,
  InProgressCard,
  InProgressWorkoutCard,
} from "@/application/today/in-progress";
import { CompositionFocusTile } from "@/components/today/composition-focus-tile";
import { TodayWorkoutTile } from "@/components/fitness/today-workout-tile";
import { useReadToday } from "@/components/reading-days/use-read-today";
import { ReadTodayButton } from "@/components/reading-days/read-today-button";
import { useTodayGreeting } from "@/components/today/use-today-greeting";
import { domainColor, type DomainId } from "@/components/list-type-visual";
import { Cover } from "@/components/ui/Cover";
import { t } from "@/i18n";

/** « p. 212 sur 580 », « p. 212 », « S2 · épisode 3 », or the author when nothing is noted. */
function progressLine(card: InProgressCard): string | null {
  if (card.kind === "series") {
    return card.next
      ? t("today.inProgress.episode", {
          season: card.next.season,
          episode: card.next.episode,
        })
      : null;
  }
  if (card.pagesRead !== null && card.pageCount !== null) {
    return t("today.inProgress.pages", { page: card.pagesRead, total: card.pageCount });
  }
  if (card.pagesRead !== null) return t("today.inProgress.page", { page: card.pagesRead });
  return card.item.author;
}

/** Across the row; in the one-column grid, a span of two would make a second column. */
const ACROSS = "col-span-2 min-w-0 @max-[19rem]:col-span-1";

/** 10 px, whatever the text size: at 200 % the room goes to the words (026 SC-007). */
const TILE_LINK =
  "grid grid-cols-[34px_minmax(0,1fr)] items-center gap-[min(0.625rem,10px)] rounded-card p-[min(0.625rem,10px)]";
const TILE_CARD = "h-full border border-trait bg-carte transition-colors duration-150";

/** Cover, title, progress line and gauge: what a tile's link holds. */
function TileContent({ card }: { card: InProgressCard }) {
  const domain: DomainId = card.kind === "book" ? "book" : "movie";
  const line = progressLine(card);
  const percent = card.kind === "book" ? card.percent : null;
  return (
    <>
      <Cover title={card.item.title} domain={domain} src={coverPathFor(card.item)} size="s" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="line-clamp-2 text-sm leading-tight font-semibold break-words text-encre">
          {card.item.title}
        </span>
        {line ? <span className="truncate text-xs text-sourdine">{line}</span> : null}
        {percent !== null ? (
          // The page line already says it; the gauge is the picture of it.
          <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-trait">
            <span
              className="block h-full rounded-full"
              style={{ width: `${percent}%`, backgroundColor: domainColor(domain) }}
            />
          </span>
        ) : null}
      </span>
    </>
  );
}

/**
 * A book being read (026 FR-006): the link to its fiche and, under it, « J'ai lu aujourd'hui ».
 * `today` is the day the card was read for: past midnight its mark no longer speaks for the
 * button, even before the new day's data is there.
 */
function BookTile({ card, today }: { card: InProgressBookCard; today: string }) {
  const current = useTodayGreeting()?.dateKey === today;
  const recorded = current && card.readToday;
  const { pressed, onPress, sheet } = useReadToday({
    book: card.item,
    recorded,
    todayPage: current ? card.todayPage : null,
    // A book « En cours » has no finish day: its day today is always one that was recorded.
    canRemove: recorded,
  });
  return (
    <>
      <div className={`flex flex-col rounded-card has-[a:hover]:border-controle ${TILE_CARD}`}>
        <Link href={`/items/${card.item.id}`} className={`flex-1 ${TILE_LINK}`}>
          <TileContent card={card} />
        </Link>
        {/* Two lines high from the start: « Lu aujourd'hui » is shorter, and a tap must not resize the tile. */}
        <div className="grid auto-rows-[minmax(3.125rem,auto)] px-[min(0.625rem,10px)] pb-[min(0.625rem,10px)]">
          <ReadTodayButton title={card.item.title} pressed={pressed} onPress={onPress} fullWidth />
        </div>
      </div>
      {sheet}
    </>
  );
}

function InProgressTile({ card, today }: { card: InProgressCard; today: string }) {
  if (card.kind === "book") return <BookTile card={card} today={today} />;
  return (
    <Link
      href={`/items/${card.item.id}`}
      className={`${TILE_LINK} ${TILE_CARD} hover:border-controle`}
    >
      <TileContent card={card} />
    </Link>
  );
}

/**
 * « En cours »: up to four books being read and series in progress, two per row, or one when
 * the grid is narrower than 19 rem (026 SC-007: a 320 px screen, large text). A séance in progress
 * or planned today (019 FR-064) comes first, across the row. The composition in focus (022 US3)
 * sits above them all; it never counts in the four tiles.
 */
export function InProgressSection({
  cards,
  workout = null,
  compositionFocus = null,
  today,
}: {
  cards: readonly InProgressCard[];
  workout?: InProgressWorkoutCard | null;
  compositionFocus?: CompositionFocusCard | null;
  /** Europe/Paris day of the cards: « Lu aujourd'hui », the focus tile's « il y a 2 jours ». */
  today: string;
}) {
  if (cards.length === 0 && workout === null && compositionFocus === null) return null;
  return (
    <section
      data-testid="today-in-progress"
      aria-labelledby="today-in-progress-title"
      className="flex flex-col gap-2"
    >
      <h2 id="today-in-progress-title" className="surtitre">
        {t("today.inProgress.title")}
      </h2>
      <div className="@container">
        <ul className="grid grid-cols-2 gap-2 @max-[19rem]:grid-cols-1">
          {compositionFocus !== null ? (
            <li className={ACROSS}>
              <CompositionFocusTile card={compositionFocus} today={today} />
            </li>
          ) : null}
          {workout !== null ? (
            <li className={ACROSS}>
              <TodayWorkoutTile card={workout} />
            </li>
          ) : null}
          {cards.map((card) => (
            <li key={card.item.id} className="min-w-0">
              <InProgressTile card={card} today={today} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
