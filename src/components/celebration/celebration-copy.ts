import type { Celebration, CelebrationLine } from "@/application/celebrations/celebration";
import { t, tPlural, type MessageKey } from "@/i18n";

const TITLE_KEY: Record<Celebration["kind"], MessageKey> = {
  book_read: "celebration.bookRead",
  film_watched: "celebration.filmWatched",
  series_finished: "celebration.seriesFinished",
  idea_realized: "celebration.ideaRealized",
  goal_reached: "celebration.goalReached",
  achievement_earned: "celebration.achievementEarned",
  composition_finished: "celebration.compositionFinished",
  composition_released: "celebration.compositionReleased",
};

/** « Série terminée : Qui a tué Laura ? » rather than « … ?. » */
function withTitle(template: string, title: string): string {
  const filled = template.replace("{title}", title);
  return /[.!?…]$/u.test(title.trim()) && filled.endsWith(`${title}.`)
    ? filled.slice(0, -1)
    : filled;
}

/** First line, warm and short (design spec § 10 « Celebrate small »). */
export function celebrationTitle(celebration: Celebration): string {
  return withTitle(t(TITLE_KEY[celebration.kind]), celebration.title);
}

/** « Ton 18e livre de l'année. » / « Objectif atteint : 20 livres en 2026. », or null. */
export function celebrationLine(line: CelebrationLine | null): string | null {
  if (line === null) return null;
  if (line.kind === "year_goal_reached") {
    return tPlural(
      line.domain === "book" ? "celebration.line.bookGoal" : "celebration.line.movieGoal",
      line.target,
      { year: line.year },
    );
  }
  if (line.count < 1) return null;
  const key = `celebration.line.${line.domain}.${line.count === 1 ? "first" : "nth"}` as MessageKey;
  return t(key).replace("{count}", String(line.count));
}

/** Where a tap on the toast leads: the item's read view, a 015 réalisation, the goal or the composition. */
export function celebrationHref(celebration: Celebration): string {
  switch (celebration.target.kind) {
    case "achievement":
      return `/progression/realisations/${celebration.target.id}`;
    case "goal":
      return `/progression/objectifs/${celebration.target.id}`;
    case "composition":
      return `/music-practice/compositions/${celebration.target.id}`;
    default:
      return `/items/${celebration.target.id}`;
  }
}
