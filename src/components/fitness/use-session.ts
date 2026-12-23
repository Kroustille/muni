"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { RowSuggestion } from "@/application/fitness/progression";
import { localCalendarDate, resolveTodayScheduledSessions } from "@/application/fitness/today";
import {
  getFitnessProgressionUseCases,
  getFitnessScheduleUseCases,
  getFitnessSessionTemplateUseCases,
  getFitnessWorkoutUseCases,
} from "@/composition/client";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";

export type SessionReading = {
  /** Deleted ones included; null when there is none. */
  template: FitnessSessionTemplate | null;
  /** Its workout still going on. */
  inProgress: FitnessWorkoutLog | undefined;
  /** « Prochaines dates », the soonest first. */
  planned: FitnessScheduledSession[];
  suggestions: RowSuggestion[];
};

async function readSession(templateId: string): Promise<SessionReading> {
  const [templates, workouts, schedule, progression] = await Promise.all([
    getFitnessSessionTemplateUseCases(),
    getFitnessWorkoutUseCases(),
    getFitnessScheduleUseCases(),
    getFitnessProgressionUseCases(),
  ]);
  const [row, logs, scheduled, skips, suggestions] = await Promise.all([
    templates.getTemplate(templateId),
    workouts.listWorkouts(),
    schedule.listScheduled(),
    workouts.listSkips(),
    progression.suggestionsForTemplate(templateId),
  ]);
  // Today's plan leaves once it was started, done or passed.
  const today = localCalendarDate();
  const settled = new Set(
    resolveTodayScheduledSessions(scheduled, row === undefined ? [] : [row], logs, skips, today)
      .filter((entry) => entry.status !== "todo")
      .map((entry) => entry.scheduled.id),
  );
  return {
    template: row ?? null,
    inProgress: logs.find(
      (log) =>
        log.status === "in_progress" &&
        log.deletedAt === null &&
        log.sessionTemplateId === templateId,
    ),
    planned: scheduled
      .filter(
        (entry) =>
          entry.sessionTemplateId === templateId &&
          entry.deletedAt === null &&
          entry.calendarDate >= today &&
          !settled.has(entry.id),
      )
      .sort((a, b) => a.calendarDate.localeCompare(b.calendarDate) || a.sortOrder - b.sortOrder),
    suggestions,
  };
}

/**
 * A séance with what its page shows, read again at every change of the device's séances and
 * planning: an edit, « Annuler », a sync. Undefined while loading.
 */
export function useSession(templateId: string): SessionReading | undefined {
  const [reading, setReading] = useState<SessionReading>();
  const turn = useRef(0);

  const refresh = useCallback(async () => {
    const mine = (turn.current += 1);
    const read = await readSession(templateId);
    if (mine === turn.current) setReading(read);
  }, [templateId]);

  useEffect(() => {
    let left = false;
    let stops: (() => void)[] = [];
    const again = () => void refresh();
    void Promise.all([getFitnessSessionTemplateUseCases(), getFitnessScheduleUseCases()]).then(
      ([templates, schedule]) => {
        if (left) return;
        stops = [templates.subscribeTemplates(again), schedule.subscribeScheduled(again)];
        again();
      },
    );
    return () => {
      left = true;
      for (const stop of stops) stop();
      // A reading still on its way is for the page just left.
      turn.current += 1;
    };
  }, [refresh]);

  return reading;
}
