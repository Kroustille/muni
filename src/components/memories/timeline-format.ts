import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Clapperboard,
  CookingPot,
  Feather,
  Flag,
  Leaf,
  Lightbulb,
  Music,
  Sprout,
} from "lucide-react";

import type { TimelineEntry, TimelineMonthKey } from "@/application/memories-growth/timeline";
import { FEATURE_VISUAL, type DomainId } from "@/components/list-type-visual";
import { compositionSessionParts } from "@/components/recap/recap-line-subtitle";
import type { RecapAchievement, RecapDomainId } from "@/domain/recap";
import { t, type MessageKey } from "@/i18n";
import { formatMonthYearFr, formatWeekdayDateFr } from "@/i18n/format";
import { capitalize } from "./souvenir-format";

/** Récap domains drawn with the app-wide domain colours (same as the récap legend). */
export const RECAP_DOMAIN_VISUAL: Record<RecapDomainId, { domain: DomainId; icon: LucideIcon }> = {
  book: { domain: "book", icon: BookOpen },
  movie: { domain: "movie", icon: Clapperboard },
  music_track: { domain: "music", icon: Music },
  recipe: { domain: "recipe", icon: CookingPot },
  fitness: { domain: "fitness", icon: FEATURE_VISUAL.fitness.icon },
  plants: { domain: "plants", icon: Leaf },
  code: { domain: "code", icon: FEATURE_VISUAL.code.icon },
};

const MUSIC_KIND: Record<NonNullable<RecapAchievement["musicLineKind"]>, MessageKey> = {
  listened: "memories.timeline.kind.listened",
  composition_finished: "recap.music.line.compositionFinished",
  dj_performed: "recap.music.line.djPerformed",
  practice_session: "recap.music.line.practiceSession",
  improvisation: "recap.music.line.improvisation",
  composition_session: "recap.music.line.compositionSession",
};

export type TimelineEntryVisual = {
  /** Colour of the thread dot and the swatch next to the label (never alone). */
  domain: DomainId;
  icon: LucideIcon;
  /** What happened: « Livre terminé », « Épisode vu », « Souvenir »… */
  label: string;
};

function domainLabel(entry: Extract<TimelineEntry, { kind: "domain" }>): string {
  const { achievement, item } = entry;
  switch (achievement.domainId) {
    case "book":
      return t("memories.timeline.kind.book");
    case "movie":
      if (achievement.subtitle) return t("memories.timeline.kind.episode");
      return t(
        item?.mediaKind === "series"
          ? "memories.timeline.kind.series"
          : "memories.timeline.kind.film",
      );
    case "music_track":
      return t(
        achievement.musicLineKind
          ? MUSIC_KIND[achievement.musicLineKind]
          : "memories.timeline.kind.listened",
      );
    case "recipe":
      return t("memories.timeline.kind.recipe");
    case "fitness":
      return t("memories.timeline.kind.workout");
    case "plants":
      return achievement.subtitleKey
        ? t(achievement.subtitleKey as MessageKey)
        : t("recap.section.plants");
    case "code":
      return t("memories.timeline.codeLine");
  }
}

export function timelineEntryVisual(entry: TimelineEntry): TimelineEntryVisual {
  switch (entry.kind) {
    case "souvenir":
      return { domain: "souvenirs", icon: Feather, label: t("memories.timeline.kind.souvenir") };
    case "achievement":
      return { domain: "souvenirs", icon: Sprout, label: t("memories.timeline.kind.achievement") };
    case "goal_completed":
      return { domain: "souvenirs", icon: Flag, label: t("memories.timeline.kind.goal") };
    case "domain": {
      const visual = RECAP_DOMAIN_VISUAL[entry.achievement.domainId];
      const icon =
        entry.achievement.sourceVegetableMilestoneId !== undefined ? Sprout : visual.icon;
      return { domain: visual.domain, icon, label: domainLabel(entry) };
    }
    case "idea_realized":
      return { domain: "idea", icon: Lightbulb, label: t("memories.timeline.kind.ideaRealized") };
    case "reading":
      return { ...RECAP_DOMAIN_VISUAL.book, label: t("memories.timeline.kind.reading") };
  }
}

/** Where an entry leads: its souvenir, item, workout, plant… (null when it has no page). */
export function timelineEntryHref(entry: TimelineEntry): string | null {
  switch (entry.kind) {
    case "souvenir":
      return `/souvenirs/${entry.souvenirId}`;
    case "achievement":
      return `/progression/realisations/${entry.achievementId}`;
    case "goal_completed":
      return `/progression/objectifs/${entry.goalId}`;
    case "domain":
      return entry.achievement.deepLinkHref ?? null;
    case "idea_realized":
      return `/items/${entry.ideaId}`;
    case "reading":
      return `/items/${entry.bookId}`;
  }
}

/** Secondary line of an entry: author, episode, practice details, an idea's project… */
export function timelineEntryMeta(
  entry: Extract<TimelineEntry, { kind: "domain" | "idea_realized" }>,
): string | null {
  if (entry.kind === "idea_realized") return entry.project?.name || null;
  const { achievement, item } = entry;
  const parts: string[] = [];
  const practice =
    achievement.musicLineKind === "practice_session" ||
    achievement.musicLineKind === "improvisation";
  // Episodes (« S2E3 »), practice details and a day's note; other subtitles repeat the label.
  if (
    (achievement.domainId === "movie" || achievement.domainId === "code" || practice) &&
    achievement.subtitle
  ) {
    parts.push(achievement.subtitle);
  }
  // 022: a composition session's stage and duration.
  parts.push(...compositionSessionParts(achievement));
  const creator = item?.author ?? item?.director ?? item?.artist ?? null;
  if (creator) parts.push(creator);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Day heading: « Aujourd'hui », « Hier », otherwise « Dimanche 8 novembre ». */
export function timelineDayLabel(date: string, today: string): string {
  if (date === today) return capitalize(t("date.today"));
  const [y, m, d] = today.split("-").map(Number);
  const yesterday = new Date(Date.UTC(y!, m! - 1, d! - 1)).toISOString().slice(0, 10);
  if (date === yesterday) return capitalize(t("date.yesterday"));
  return capitalize(formatWeekdayDateFr(date));
}

/** Month heading parts: « Novembre » and « 2026 ». */
export function timelineMonthLabel({ year, month }: TimelineMonthKey): {
  month: string;
  year: string;
} {
  const label = formatMonthYearFr(`${year}-${String(month).padStart(2, "0")}`);
  return { month: capitalize(label.replace(/\s*\d{4}$/, "")), year: String(year) };
}
