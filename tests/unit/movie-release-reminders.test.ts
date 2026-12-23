import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  canRemindToday,
  followReleaseReminder,
  readReleaseReminderPrefs,
  scheduleReleaseReminder,
  subscribeReleaseReminders,
  writeReleaseReminderPrefs,
} from "@/application/movies/release-reminders";
import { reminderMessage, ReminderSheetBody } from "@/components/movies/release-reminder-sheet";

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => ({}),
  getUnfinishedTexts: () => ({}),
}));

/** 028 T2854: the reminder of a series, kept on this device. */

const notified = vi.fn<(title: string) => void>();
const DAY_MS = 24 * 3_600_000;

beforeEach(() => {
  notified.mockReset();
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) });
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
  const events = new EventTarget();
  vi.stubGlobal("window", {
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  });
  vi.stubGlobal(
    "Notification",
    class {
      static permission = "granted";
      constructor(title: string) {
        notified(title);
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the reminder of a series", () => {
  it("comes at 9 h on the day, and not once stopped", () => {
    followReleaseReminder("s1", "Severance", "2026-12-24");
    followReleaseReminder("s2", "Dark", "2026-12-24")();
    vi.advanceTimersByTime(23 * 3_600_000 - 1);
    expect(notified).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(notified).toHaveBeenCalledExactlyOnceWith("Severance");
  });

  it("waits for a day months away: a browser's timer is shorter than that", () => {
    const stop = followReleaseReminder("s1", "Severance", "2027-03-01");
    expect(scheduleReleaseReminder("s1", "Severance", "2027-03-01")).toBeNull();
    vi.advanceTimersByTime(60 * DAY_MS);
    expect(notified).not.toHaveBeenCalled();
    vi.advanceTimersByTime(9 * DAY_MS);
    expect(notified).toHaveBeenCalledOnce();
    stop();
  });

  it("can be stopped after its first long wait", () => {
    const stop = followReleaseReminder("s1", "Severance", "2027-03-01");
    vi.advanceTimersByTime(30 * DAY_MS);
    stop();
    vi.advanceTimersByTime(90 * DAY_MS);
    expect(notified).not.toHaveBeenCalled();
  });

  it("does nothing for a day gone, or no day at all", () => {
    followReleaseReminder("s1", "Severance", "2026-12-23");
    followReleaseReminder("s1", "Severance", "demain");
    vi.advanceTimersByTime(90 * DAY_MS);
    expect(notified).not.toHaveBeenCalled();
  });

  it("can still come today until 9 h", () => {
    expect(canRemindToday(new Date(2026, 11, 23, 8, 59))).toBe(true);
    expect(canRemindToday(new Date(2026, 11, 23, 9, 0))).toBe(false);
  });

  it("tells the page about a change, here or in another tab", () => {
    const changed = vi.fn();
    const stop = subscribeReleaseReminders(changed);
    writeReleaseReminderPrefs("s1", { enabled: true, airDate: "2027-01-12" });
    expect(readReleaseReminderPrefs("s1")).toEqual({ enabled: true, airDate: "2027-01-12" });
    window.dispatchEvent(new Event("storage"));
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
    writeReleaseReminderPrefs("s1", { enabled: false, airDate: null });
    window.dispatchEvent(new Event("storage"));
    expect(changed).toHaveBeenCalledTimes(2);
  });
});

describe("its sheet", () => {
  const off = { enabled: false, airDate: null };
  const on = { enabled: true, airDate: "2027-01-12" };

  it("names what it did", () => {
    expect(reminderMessage(off, off)).toBeNull();
    expect(reminderMessage(on, { ...on })).toBeNull();
    // Notifications refused: the day is kept, no reminder came of it.
    expect(reminderMessage(off, { ...on, enabled: false })).toBeNull();
    expect(reminderMessage(off, on)).toBe("Rappel ajouté");
    expect(reminderMessage(on, { ...on, enabled: false })).toBe("Rappel retiré");
    expect(reminderMessage(on, { ...on, airDate: "2027-01-19" })).toBe("Rappel modifié");
  });

  const html = (props: Partial<Parameters<typeof ReminderSheetBody>[0]>) =>
    renderToStaticMarkup(
      createElement(ReminderSheetBody, {
        prefs: off,
        today: "2026-12-23",
        refused: false,
        onDate() {},
        onToggle() {},
        ...props,
      }),
    );

  it("asks for the day first, then offers the switch", () => {
    expect(html({})).toContain("Choisir un jour");
    expect(html({})).not.toContain('role="switch"');
    expect(html({ prefs: on })).toContain('aria-checked="true"');
    expect(html({ prefs: on })).toContain("12 janv. 2027");
  });

  it("says why it stays off when notifications are refused", () => {
    expect(html({ prefs: { ...on, enabled: false }, refused: true })).toContain('role="status"');
  });
});
