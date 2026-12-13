import type { RecapAchievement } from "@/domain/recap";
import { monthLabelForAchievement } from "@/application/recap/period";
import { stageLabel } from "@/components/music-practice/composition-format";
import { formatCalendarDateFr, formatDurationFr } from "@/i18n/format";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t, type MessageKey } from "@/i18n";

const MUSIC_LINE_KEY: Record<NonNullable<RecapAchievement["musicLineKind"]>, MessageKey> = {
  listened: "recap.music.line.listened",
  composition_finished: "recap.music.line.compositionFinished",
  dj_performed: "recap.music.line.djPerformed",
  practice_session: "recap.music.line.practiceSession",
  improvisation: "recap.music.line.improvisation",
  composition_session: "recap.music.line.compositionSession",
};

/** 022: « Arrangement · 1 h 25 » after « Séance de composition », when known. */
export function compositionSessionParts(achievement: RecapAchievement): string[] {
  const session = achievement.compositionSession;
  if (achievement.musicLineKind !== "composition_session" || session === undefined) return [];
  const parts: string[] = [];
  if (session.stage !== null) parts.push(stageLabel(session.stage));
  if (session.durationMinutes !== null) parts.push(formatDurationFr(session.durationMinutes));
  return parts;
}

/** Secondary line of a recap entry: [month ·] label · date (« 8 nov. », with the year when not this year). */
export function recapLineSubtitle(
  achievement: RecapAchievement,
  showMonth: boolean,
  todayKey: string = localCalendarDate(),
): string {
  const parts: string[] = [];
  if (showMonth) parts.push(monthLabelForAchievement(achievement.occurredOn));
  if (achievement.domainId === "music_track" && achievement.musicLineKind) {
    parts.push(
      t(MUSIC_LINE_KEY[achievement.musicLineKind]),
      ...compositionSessionParts(achievement),
    );
  } else if (achievement.subtitleKey) {
    parts.push(t(achievement.subtitleKey as MessageKey));
  } else if (achievement.subtitle) {
    parts.push(achievement.subtitle);
  }
  parts.push(formatCalendarDateFr(achievement.occurredOn, todayKey));
  return parts.filter(Boolean).join(" · ");
}
