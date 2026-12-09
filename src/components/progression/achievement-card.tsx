import { Sprout } from "lucide-react";
import Link from "next/link";

import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import { LinkChip } from "@/components/memories/souvenir-chips";
import { linkKey, souvenirCardDate } from "@/components/memories/souvenir-format";
import type { Achievement } from "@/domain/achievement";
import { achievementHref, achievementOriginLabel } from "./achievement-format";

/**
 * One réalisation in the Réalisations tab: the day it was earned, its title, the user's words
 * for a manual one, what earned it (the 10th book…) and a quiet origin line. No badge, points
 * or level (FR-023). The whole card opens the detail.
 */
export function AchievementCard({
  achievement,
  today,
  resolvedLinks,
}: {
  achievement: Achievement;
  today: string;
  resolvedLinks: Map<string, ResolvedSouvenirLink>;
}) {
  const links = achievement.links
    .map((link) => resolvedLinks.get(linkKey(link)))
    .filter((row): row is ResolvedSouvenirLink => row !== undefined);
  return (
    <Link
      href={achievementHref(achievement.id)}
      data-testid="achievement-card"
      data-origin={achievement.origin}
      className="flex items-start gap-3 rounded-card border border-trait bg-carte p-4 text-encre transition-colors duration-150 hover:border-sourdine"
    >
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-aube-pale text-aube-texte"
      >
        <Sprout className="size-[1.125rem]" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span
          className="surtitre"
          style={{ color: "var(--aube-texte)" }}
          data-testid="achievement-date"
        >
          {souvenirCardDate(achievement.earnedOn, today)}
        </span>
        <span
          className="font-display text-[1.0625rem] leading-snug font-bold break-words"
          data-testid="achievement-title"
        >
          {achievement.title}
        </span>
        {achievement.body ? (
          <span className="line-clamp-2 font-voice text-[0.9375rem] leading-[1.4] break-words whitespace-pre-line">
            {achievement.body}
          </span>
        ) : null}
        {links.length > 0 ? (
          <span className="mt-1 flex flex-wrap gap-1.5">
            {links.map((row) => (
              <LinkChip key={linkKey(row.link)} resolved={row} />
            ))}
          </span>
        ) : null}
        <span className="text-[0.8125rem] text-sourdine" data-testid="achievement-origin">
          {achievementOriginLabel(achievement)}
        </span>
      </span>
    </Link>
  );
}
