const STORAGE_PREFIX = "muni:movie-release-reminder:";

export type ReleaseReminderPrefs = {
  enabled: boolean;
  airDate: string | null;
};

function storageKey(movieItemId: string): string {
  return `${STORAGE_PREFIX}${movieItemId}`;
}

export function readReleaseReminderPrefs(movieItemId: string): ReleaseReminderPrefs {
  if (typeof localStorage === "undefined") {
    return { enabled: false, airDate: null };
  }
  try {
    const raw = localStorage.getItem(storageKey(movieItemId));
    if (!raw) return { enabled: false, airDate: null };
    const parsed = JSON.parse(raw) as Partial<ReleaseReminderPrefs>;
    return {
      enabled: parsed.enabled === true,
      airDate: typeof parsed.airDate === "string" ? parsed.airDate : null,
    };
  } catch {
    return { enabled: false, airDate: null };
  }
}

export function writeReleaseReminderPrefs(movieItemId: string, prefs: ReleaseReminderPrefs): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(storageKey(movieItemId), JSON.stringify(prefs));
  for (const listener of listeners) listener();
}

const listeners = new Set<() => void>();

/** Calls back after a write of this tab, or of another one. */
export function subscribeReleaseReminders(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof Notification === "undefined") return "denied";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return Notification.requestPermission();
}

const REMINDER_HOUR = 9;

/** The longest wait a timer takes: beyond it, the browser fires at once. */
const LONGEST_WAIT_MS = 2 ** 31 - 1;

/** Until 09:00 local on `airDate` (YYYY-MM-DD); null when it isn't a day. */
function reminderWait(airDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(airDate);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  return new Date(year, month, day, REMINDER_HOUR).getTime() - Date.now();
}

/** Schedules a one-shot local notification at 09:00 local on `airDate`, within 24 days. */
export function scheduleReleaseReminder(
  movieItemId: string,
  title: string,
  airDate: string,
): number | null {
  if (typeof window === "undefined") return null;
  const delay = reminderWait(airDate);
  if (delay === null || delay <= 0 || delay > LONGEST_WAIT_MS) return null;
  const timeoutId = window.setTimeout(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    new Notification(title, {
      body: "Nouvel épisode disponible aujourd'hui.",
      tag: `muni-episode-${movieItemId}`,
    });
  }, delay);
  return timeoutId;
}

export function cancelScheduledReminder(timeoutId: number | null): void {
  if (timeoutId === null || typeof window === "undefined") return;
  window.clearTimeout(timeoutId);
}

/** The same notification however far the day is, as long as the page stays open. Returns the stop. */
export function followReleaseReminder(
  movieItemId: string,
  title: string,
  airDate: string,
): () => void {
  let timer: number | null = null;
  const plan = () => {
    timer =
      (reminderWait(airDate) ?? 0) > LONGEST_WAIT_MS
        ? window.setTimeout(plan, LONGEST_WAIT_MS)
        : scheduleReleaseReminder(movieItemId, title, airDate);
  };
  plan();
  return () => cancelScheduledReminder(timer);
}

/** Whether a reminder for `today` can still come. */
export function canRemindToday(now: Date = new Date()): boolean {
  return now.getHours() < REMINDER_HOUR;
}
