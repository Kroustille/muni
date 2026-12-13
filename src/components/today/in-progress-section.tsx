import Link from "next/link";

import { coverPathFor } from "@/application/covers/cover-path";
import type { CompositionFocusCard } from "@/application/music-practice/composition-focus";
import type { InProgressCard, InProgressWorkoutCard } from "@/application/today/in-progress";
import { CompositionFocusTile } from "@/components/today/composition-focus-tile";
import { TodayWorkoutTile } from "@/components/fitness/today-workout-tile";
import { domainColor, type DomainId } from "@/components/list-type-visual";
import { Cover } from "@/components/ui/Cover";
import { t } from "@/i18n";

function fill(template: string, values: Record<string, number>): string {
  return Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    template,
  );
}

/** « p. 212 sur 580 », « p. 212 », « S2 · épisode 3 », or the author when nothing is noted. */
function progressLine(card: InProgressCard): string | null {
  if (card.kind === "series") {
    return card.next
      ? fill(t("today.inProgress.episode"), {
          season: card.next.season,
          episode: card.next.episode,
        })
      : null;
  }
  if (card.pagesRead !== null && card.pageCount !== null) {
    return fill(t("today.inProgress.pages"), { page: card.pagesRead, total: card.pageCount });
  }
  if (card.pagesRead !== null) return fill(t("today.inProgress.page"), { page: card.pagesRead });
  return card.item.author;
}

function InProgressTile({ card }: { card: InProgressCard }) {
  const domain: DomainId = card.kind === "book" ? "book" : "movie";
  const line = progressLine(card);
  const percent = card.kind === "book" ? card.percent : null;
  return (
    <Link
      href={`/items/${card.item.id}`}
      className="grid h-full grid-cols-[34px_minmax(0,1fr)] items-center gap-2.5 rounded-card border border-trait bg-carte p-2.5 transition-colors duration-150 hover:border-controle"
    >
      <Cover title={card.item.title} domain={domain} src={coverPathFor(card.item)} size="s" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="line-clamp-2 text-sm leading-tight font-semibold text-encre">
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
    </Link>
  );
}

/**
 * « En cours »: up to four books being read and series in progress, two per row. A séance in
 * progress or planned today (019 FR-064) comes first, across the row. The composition in focus
 * (022 US3) sits above them all; it never counts in the four tiles.
 */
export function InProgressSection({
  cards,
  workout = null,
  compositionFocus = null,
  today = "",
}: {
  cards: readonly InProgressCard[];
  workout?: InProgressWorkoutCard | null;
  compositionFocus?: CompositionFocusCard | null;
  /** Europe/Paris day, for the focus tile's « il y a 2 jours ». */
  today?: string;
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
      <ul className="grid grid-cols-2 gap-2">
        {compositionFocus !== null ? (
          <li className="col-span-2 min-w-0">
            <CompositionFocusTile card={compositionFocus} today={today} />
          </li>
        ) : null}
        {workout !== null ? (
          <li className="col-span-2 min-w-0">
            <TodayWorkoutTile card={workout} />
          </li>
        ) : null}
        {cards.map((card) => (
          <li key={card.item.id} className="min-w-0">
            <InProgressTile card={card} />
          </li>
        ))}
      </ul>
    </section>
  );
}
