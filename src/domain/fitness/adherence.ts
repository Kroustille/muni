import type { FitnessScheduledSession } from "./scheduled-session";
import type { FitnessSessionTemplate } from "./session-template";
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
      const linked = completed.find(
        (log) => !used.has(log.id) && log.scheduledSessionId === row.id,
      );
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
