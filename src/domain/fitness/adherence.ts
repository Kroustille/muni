import type { FitnessScheduledSession } from "./scheduled-session";
import type { FitnessSessionTemplate } from "./session-template";
import { resolveScheduledSessionTitle, scheduledRowHasActivity } from "./scheduled-display";
import type { FitnessSkipRecord, FitnessWorkoutLog } from "./workout-log";

/** Monday = 1 … Sunday = 7 (ISO weekday). */
export function isoWeekdayFromCalendarDate(calendarDate: string): number {
  const [y, m, d] = calendarDate.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

export function startOfWeekMonday(calendarDate: string): string {
  const [y, m, d] = calendarDate.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const weekday = isoWeekdayFromCalendarDate(calendarDate);
  date.setDate(date.getDate() - (weekday - 1));
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function datesInWeek(weekStartMonday: string): string[] {
  const [y, m, d] = weekStartMonday.split("-").map(Number);
  const start = new Date(y, m - 1, d);
  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    const yy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, "0");
    const dd = String(cur.getDate()).padStart(2, "0");
    dates.push(`${yy}-${mm}-${dd}`);
  }
  return dates;
}

export type SessionDayStatus = "planned" | "completed" | "skipped" | "none";

export type WeekAdherenceSession = {
  scheduledSessionId: string;
  sessionTemplateId: string;
  title: string;
  calendarDate: string;
  status: SessionDayStatus;
};

export type WeekAdherenceView = {
  weekStart: string;
  sessions: WeekAdherenceSession[];
  plannedCount: number;
  completedCount: number;
  skippedCount: number;
};

export function buildWeekAdherenceView(
  scheduled: FitnessScheduledSession[],
  templates: FitnessSessionTemplate[],
  logs: FitnessWorkoutLog[],
  skips: FitnessSkipRecord[],
  referenceDate: string,
): WeekAdherenceView {
  const weekStart = startOfWeekMonday(referenceDate);
  const weekDates = new Set(datesInWeek(weekStart));
  const templateById = new Map(templates.filter((t) => t.deletedAt === null).map((t) => [t.id, t]));
  const sessions: WeekAdherenceSession[] = [];

  for (const row of scheduled.filter(
    (s) => s.deletedAt === null && weekDates.has(s.calendarDate),
  )) {
    const template = templateById.get(row.sessionTemplateId);
    if (template === undefined && !scheduledRowHasActivity(row, logs, skips)) {
      continue;
    }
    const title = resolveScheduledSessionTitle(row, template, logs, skips);
    if (title === null) continue;
    const completed = logs.some(
      (l) =>
        l.deletedAt === null &&
        l.status === "completed" &&
        l.calendarDate === row.calendarDate &&
        l.scheduledSessionId === row.id,
    );
    const skipped = skips.some(
      (s) =>
        s.deletedAt === null &&
        s.calendarDate === row.calendarDate &&
        s.scheduledSessionId === row.id,
    );
    let status: SessionDayStatus = "planned";
    if (completed) status = "completed";
    else if (skipped) status = "skipped";
    sessions.push({
      scheduledSessionId: row.id,
      sessionTemplateId: row.sessionTemplateId,
      title,
      calendarDate: row.calendarDate,
      status,
    });
  }

  sessions.sort(
    (a, b) => a.calendarDate.localeCompare(b.calendarDate) || a.title.localeCompare(b.title),
  );

  const plannedCount = sessions.length;
  // Every workout completed this week counts, planned or not (séance libre, picked séance).
  const completedCount = countCompletedWorkoutsInWeek(logs, weekStart);
  const skippedCount = sessions.filter((s) => s.status === "skipped").length;

  return {
    weekStart,
    sessions,
    plannedCount,
    completedCount,
    skippedCount,
  };
}

export function countCompletedWorkoutsInWeek(
  logs: FitnessWorkoutLog[],
  weekStartMonday: string,
): number {
  const weekDates = new Set(datesInWeek(weekStartMonday));
  return logs.filter(
    (l) => l.deletedAt === null && l.status === "completed" && weekDates.has(l.calendarDate),
  ).length;
}

/* ---------------------------------------------------------------------------------------- */
/* 019 FR-063: the week strip, one cell per day.                                             */
/* ---------------------------------------------------------------------------------------- */

/** fait (a completed workout) > prévu (a plan still open) > passé (« Passer ») > rien. */
export type WeekDayState = "done" | "planned" | "skipped" | "none";

export type WeekDay = {
  calendarDate: string;
  /** 1 = Monday … 7 = Sunday. */
  isoWeekday: number;
  state: WeekDayState;
  /** Completed workouts that day, planned or not (a séance libre counts). */
  done: number;
  /** Planned séances of the day not done and not passed yet. */
  planned: number;
  /** Planned séances passed with « Passer ». */
  skipped: number;
};

export type WeekDaysView = {
  weekStart: string;
  /** Seven cells, Monday first. */
  days: WeekDay[];
  /** Completed workouts of the week: the `count` of « {n} séances cette semaine ». */
  completedCount: number;
};

const isCompleted = (log: FitnessWorkoutLog) =>
  log.deletedAt === null && log.status === "completed";

function dayState(done: number, planned: number, skipped: number): WeekDayState {
  if (done > 0) return "done";
  if (planned > 0) return "planned";
  return skipped > 0 ? "skipped" : "none";
}

/**
 * The week of `referenceDate`, Monday to Sunday. A planned séance is done when a completed
 * workout of that day is linked to it, or else is the same séance started another way (from its
 * page); each workout fulfils one plan at most. Deleted rows never count, and a plan whose séance
 * was deleted is dropped unless it was done or passed.
 */
export function weekDays(
  scheduled: FitnessScheduledSession[],
  templates: FitnessSessionTemplate[],
  logs: FitnessWorkoutLog[],
  skips: FitnessSkipRecord[],
  referenceDate: string,
): WeekDaysView {
  const weekStart = startOfWeekMonday(referenceDate);
  const liveTemplates = new Set(templates.filter((t) => t.deletedAt === null).map((t) => t.id));
  const days = datesInWeek(weekStart).map((calendarDate, index): WeekDay => {
    const completed = logs.filter((log) => isCompleted(log) && log.calendarDate === calendarDate);
    const plans = scheduled
      .filter((row) => row.deletedAt === null && row.calendarDate === calendarDate)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const used = new Set<string>();
    const open: FitnessScheduledSession[] = [];
    // Linked workouts first, so a same-séance match never takes another plan's workout.
    for (const row of plans) {
      const linked = completed.find((log) => !used.has(log.id) && log.scheduledSessionId === row.id);
      if (linked !== undefined) used.add(linked.id);
      else open.push(row);
    }
    let planned = 0;
    let skipped = 0;
    for (const row of open) {
      const passed = skips.some(
        (skip) =>
          skip.deletedAt === null &&
          skip.scheduledSessionId === row.id &&
          skip.calendarDate === calendarDate,
      );
      const same = completed.find(
        (log) =>
          !used.has(log.id) &&
          log.scheduledSessionId === null &&
          log.sessionTemplateId === row.sessionTemplateId,
      );
      if (same !== undefined) used.add(same.id);
      else if (passed) skipped += 1;
      else if (liveTemplates.has(row.sessionTemplateId)) planned += 1;
    }
    return {
      calendarDate,
      isoWeekday: index + 1,
      state: dayState(completed.length, planned, skipped),
      done: completed.length,
      planned,
      skipped,
    };
  });
  return {
    weekStart,
    days,
    completedCount: days.reduce((total, entry) => total + entry.done, 0),
  };
}
