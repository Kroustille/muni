"use client";

import { useEffect, useState } from "react";

import { addDays, compositionDayKey } from "@/domain/music-practice/composition-day";
import {
  elapsedMinutes,
  isLeftRunning,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import { t } from "@/i18n";
import {
  formatClockTimeFr,
  formatDaysAgoFr,
  formatDurationFr,
  formatWeekdayDateFr,
} from "@/i18n/format";
import { fill } from "./composition-format";

/**
 * Now, refreshed when the elapsed minute of `startedAt` changes (and when the page shows again):
 * the running card reads the stored start, never a counter (FR-024).
 */
export function useElapsedNow(startedAt: string | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    const start = Date.parse(startedAt);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      const into = (((current - start) % 60_000) + 60_000) % 60_000;
      timer = setTimeout(tick, 60_000 - into + 50);
    };
    tick();
    const onVisible = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [startedAt]);
  return now;
}

/** « Séance en cours · 47 min », or « Le minuteur tourne depuis hier, 21 h 10 » past 4 h. */
export function runningHeading(
  session: Pick<CompositionSession, "startedAt" | "endedAt" | "deletedAt">,
  nowMs: number,
  today: string,
): string {
  const startedAt = session.startedAt!;
  if (isLeftRunning(session, nowMs)) {
    const time = formatClockTimeFr(startedAt);
    const day = compositionDayKey(Date.parse(startedAt));
    if (day === today) return fill(t("musicPractice.session.runningSinceToday"), { time });
    const when =
      day === addDays(today, -1) ? formatDaysAgoFr(day, today) : formatWeekdayDateFr(day);
    return fill(t("musicPractice.session.runningSince"), { when, time });
  }
  const elapsed = elapsedMinutes(startedAt, nowMs);
  if (elapsed < 1) return t("musicPractice.session.runningNow");
  return fill(t("musicPractice.session.running"), { duration: formatDurationFr(elapsed) });
}
