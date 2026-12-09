import type { RecapAchievement } from "@/domain/recap";
import { monthLabelForAchievement } from "@/application/recap/period";
import { formatCalendarDateFr } from "@/domain/date-format-fr";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t, type MessageKey } from "@/i18n";

const MUSIC_LINE_KEY: Record<NonNullable<RecapAchievement["musicLineKind"]>, MessageKey> = {
  listened: "recap.music.line.listened",
  composition_finished: "recap.music.line.compositionFinished",
  dj_performed: "recap.music.line.djPerformed",
  practice_session: "recap.music.line.practiceSession",
  improvisation: "recap.music.line.improvisation",
};

/** Secondary line of a recap entry: [month ·] label · date (« 8 nov. », with the year when not this year). */
export function recapLineSubtitle(
  achievement: RecapAchievement,
  showMonth: boolean,
  todayKey: string = localCalendarDate(),
): string {
  const parts: string[] = [];
  if (showMonth) parts.push(monthLabelForAchievement(achievement.occurredOn));
  if (achievement.domainId === "music_track" && achievement.musicLineKind) {
    parts.push(t(MUSIC_LINE_KEY[achievement.musicLineKind]));
  } else if (achievement.subtitleKey) {
    parts.push(t(achievement.subtitleKey as MessageKey));
  } else if (achievement.subtitle) {
    parts.push(achievement.subtitle);
  }
  parts.push(formatCalendarDateFr(achievement.occurredOn, todayKey));
  return parts.filter(Boolean).join(" · ");
}
