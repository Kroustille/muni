"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import {
  canRemindToday,
  followReleaseReminder,
  readReleaseReminderPrefs,
  requestNotificationPermission,
  subscribeReleaseReminders,
  writeReleaseReminderPrefs,
  type ReleaseReminderPrefs,
} from "@/application/movies/release-reminders";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { SwitchRow } from "@/components/fitness/switch-row";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useUndoDelete } from "@/components/UndoToast";
import type { Item } from "@/domain/item";
import { addDaysToDay, localCalendarDate } from "@/domain/music-practice-dates";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";

const NONE: ReleaseReminderPrefs = { enabled: false, airDate: null };
const nothingOnServer = () => JSON.stringify(NONE);

/** What this device remembers for one series, as it changes. */
function usePrefs(itemId: string): ReleaseReminderPrefs {
  const stored = useSyncExternalStore(
    subscribeReleaseReminders,
    () => JSON.stringify(readReleaseReminderPrefs(itemId)),
    nothingOnServer,
  );
  return useMemo(() => JSON.parse(stored) as ReleaseReminderPrefs, [stored]);
}

/**
 * The reminder of a series (028): the page calls it once, and the reminder is scheduled for as
 * long as the page is there, its sheet open or not.
 */
export function useReleaseReminder(item: Item): ReleaseReminderPrefs {
  const { id, title } = item;
  const prefs = usePrefs(id);
  const isSeries = item.type === "movie" && item.mediaKind === "series";
  const { enabled, airDate } = isSeries ? prefs : NONE;
  useEffect(() => {
    if (!enabled || airDate === null) return;
    return followReleaseReminder(id, title, airDate);
  }, [id, title, enabled, airDate]);
  return isSeries ? prefs : NONE;
}

/** It will come: a day alone, or a switch without a day, reminds of nothing. */
export const isReminderSet = ({ enabled, airDate }: ReleaseReminderPrefs): boolean =>
  enabled && airDate !== null;

/** What the sheet did, in a few words; null when nothing changed. */
export function reminderMessage(
  before: ReleaseReminderPrefs,
  after: ReleaseReminderPrefs,
): string | null {
  if (before.enabled === after.enabled && before.airDate === after.airDate) return null;
  if (isReminderSet(before) && !isReminderSet(after)) return t("edit.removed.reminder");
  if (!isReminderSet(before) && isReminderSet(after)) return t("edit.added.reminder");
  return t("edit.saved.reminder");
}

/** A day further than this is a slip of the finger. */
const FURTHEST_DAYS = 5 * 366;

/** « Rappel pour le prochain épisode »: a day turns it on, the switch turns it off. */
export function ReleaseReminderSheet({
  item,
  open,
  onClose,
}: {
  item: Item;
  open: boolean;
  onClose(): void;
}): ReactNode {
  const focus = useSheetFocus("reminder", isReminderSet(usePrefs(item.id)));
  if (!open) return null;
  return (
    <OpenReminderSheet
      item={item}
      onClose={() => {
        onClose();
        focus.closed();
      }}
    />
  );
}

function OpenReminderSheet({ item: { id }, onClose }: { item: Item; onClose(): void }) {
  const { showUndo } = useUndoDelete();
  const prefs = usePrefs(id);
  const [today] = useState(() => localCalendarDate());
  const [first] = useState(() => (canRemindToday() ? today : addDaysToDay(today, 1)));
  const [dating, setDating] = useState(false);
  const [refused, setRefused] = useState(false);

  /** The toast comes once the sheet is gone, whatever closed it. */
  const [closing] = useState(() => {
    let before = readReleaseReminderPrefs(id);
    return {
      say(show: typeof showUndo) {
        const old = before;
        const after = readReleaseReminderPrefs(id);
        const message = reminderMessage(old, after);
        before = after;
        if (message === null) return;
        show({
          message,
          actionLabel: t("action.cancel"),
          onUndo: () => writeReleaseReminderPrefs(id, old),
        });
      },
    };
  });
  const latestShow = useRef(showUndo);
  latestShow.current = showUndo;
  useEffect(() => {
    // The day typed when the page is left is given by the date sheet, which goes after this one.
    return () => void setTimeout(() => closing.say(latestShow.current), 0);
  }, [closing]);

  /** Inside the tap when it can be: iPhone asks for the permission nowhere else. */
  const turnOn = async (airDate: string | null) => {
    const allowed = (await requestNotificationPermission()) === "granted";
    setRefused(!allowed);
    writeReleaseReminderPrefs(id, { enabled: allowed, airDate });
  };

  return (
    <>
      <Sheet open onClose={onClose} title={t("movies.reminder.enable")} testId="reminder-sheet">
        <ReminderSheetBody
          prefs={prefs}
          today={today}
          refused={refused}
          onDate={() => setDating(true)}
          onToggle={(next) => {
            if (next) void turnOn(prefs.airDate);
            else writeReleaseReminderPrefs(id, { ...prefs, enabled: false });
          }}
        />
      </Sheet>
      <DateSheet
        open={dating}
        onClose={() => setDating(false)}
        title={t("movies.reminder.airDate")}
        value={prefs.airDate}
        today={today}
        min={first}
        max={addDaysToDay(today, FURTHEST_DAYS)}
        chips={["today"]}
        onPick={(day) => {
          // Kept at once: the answer about notifications may never come.
          writeReleaseReminderPrefs(id, { ...prefs, airDate: day });
          void turnOn(day);
        }}
      />
    </>
  );
}

/** What the sheet holds, without state; exported for its test. */
export function ReminderSheetBody({
  prefs: { enabled, airDate },
  today,
  refused,
  onDate,
  onToggle,
}: {
  prefs: ReleaseReminderPrefs;
  today: string;
  refused: boolean;
  onDate(): void;
  onToggle(next: boolean): void;
}): ReactNode {
  const day = airDate === null ? null : formatCalendarDateFr(airDate, today);
  return (
    <div className="flex flex-col gap-3 pt-1 pb-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="font-semibold">{t("movies.reminder.airDate")}</span>
        <Button
          variant="secondary"
          size="sm"
          aria-label={
            day === null
              ? undefined
              : t("edit.openValue", { field: t("edit.name.airDate"), value: day })
          }
          data-testid="reminder-sheet-date"
          onClick={onDate}
        >
          {day ?? t("edit.date.choose")}
        </Button>
      </div>
      {airDate === null ? (
        <p className="text-sm text-sourdine">{t("edit.reminder.hint")}</p>
      ) : (
        <SwitchRow
          label={t("edit.reminder.on")}
          hint={t("edit.reminder.hint")}
          checked={enabled}
          onChange={onToggle}
          testId="reminder-sheet-on"
        />
      )}
      {refused ? (
        <p role="status" className="text-sm text-encre">
          {t("edit.reminder.refused")}
        </p>
      ) : null}
    </div>
  );
}
