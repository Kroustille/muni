import Link from "next/link";

import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import type { Souvenir } from "@/domain/souvenir";
import { FavouriteMark, LinkChip, MoodPill, PlaceChip } from "./souvenir-chips";
import { linkKey, souvenirCardDate } from "./souvenir-format";

/** Favourites wear the aube motif reserved for moments (design spec § 7). */
const MOMENT =
  "rounded-[1.125rem] border-[color-mix(in_srgb,var(--aube)_40%,var(--trait))] bg-[linear-gradient(160deg,var(--aube-pale),var(--carte)_75%)]";
const PLAIN = "rounded-card border-trait bg-carte";

/**
 * One souvenir in the Souvenirs tab: date, title, the user's words in Newsreader italic, then
 * mood, place and link chips. The whole card opens the detail.
 */
export function SouvenirCard({
  souvenir,
  today,
  resolvedLinks,
}: {
  souvenir: Souvenir;
  today: string;
  resolvedLinks: Map<string, ResolvedSouvenirLink>;
}) {
  const links = souvenir.links
    .map((link) => resolvedLinks.get(linkKey(link)))
    .filter((row): row is ResolvedSouvenirLink => row !== undefined);
  const hasChips = souvenir.mood !== null || souvenir.place !== null || links.length > 0;

  return (
    <Link
      href={`/souvenirs/${souvenir.id}`}
      data-testid="souvenir-card"
      data-favourite={souvenir.favourite || undefined}
      className={`flex flex-col gap-1.5 border p-4 text-encre transition-colors duration-150 hover:border-sourdine ${
        souvenir.favourite ? MOMENT : PLAIN
      }`}
    >
      <span className="flex items-center justify-between gap-2">
        <span
          className="surtitre"
          style={souvenir.favourite ? { color: "var(--aube-texte)" } : undefined}
          data-testid="souvenir-date"
        >
          {souvenirCardDate(souvenir.occurredOn, today)}
        </span>
        {souvenir.favourite ? <FavouriteMark /> : null}
      </span>
      <span className="font-display text-[1.0625rem] leading-snug font-bold break-words">
        {souvenir.title}
      </span>
      {souvenir.body ? (
        <span
          className="line-clamp-3 font-voice text-[0.9375rem] leading-[1.4] break-words whitespace-pre-line"
          data-testid="souvenir-body"
        >
          {souvenir.body}
        </span>
      ) : null}
      {hasChips ? (
        <span className="mt-1 flex flex-wrap gap-1.5">
          {souvenir.mood ? <MoodPill mood={souvenir.mood} /> : null}
          {souvenir.place ? <PlaceChip place={souvenir.place} /> : null}
          {links.map((row) => (
            <LinkChip key={linkKey(row.link)} resolved={row} />
          ))}
        </span>
      ) : null}
    </Link>
  );
}
