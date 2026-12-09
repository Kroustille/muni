import type { MemoriesDeviceStore, MemoriesPrefs } from "@/application/ports/memories-device-store";
import type {
  AchievementStore,
  SouvenirStore,
  Unsubscribe,
} from "@/application/ports/memories-growth-repositories";
import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";
import type { Achievement } from "@/domain/achievement";
import type { BookMood } from "@/domain/item-book";
import type { Souvenir, SouvenirLink } from "@/domain/souvenir";
import { souvenirCalendarDay } from "./souvenir-use-cases";

/**
 * Ce jour-là (015 US4, research R8): souvenirs and réalisations dated on today's month and day
 * in a previous year come back on Aujourd'hui. Computed locally; the dismissal (per calendar
 * day) and the on/off switch are device-local and never synced.
 */

export const ON_THIS_DAY_LIMIT = 3;

export const DEFAULT_MEMORIES_PREFS: MemoriesPrefs = { onThisDayEnabled: true };

export type OnThisDayEntry =
  | {
      kind: "souvenir";
      id: string;
      title: string;
      body: string | null;
      mood: BookMood | null;
      place: string | null;
      favourite: boolean;
      links: SouvenirLink[];
      occurredOn: string;
      /** Whole calendar years since then (≥ 1): « il y a 1 an ». */
      yearsAgo: number;
    }
  | {
      kind: "achievement";
      id: string;
      title: string;
      body: string | null;
      occurredOn: string;
      yearsAgo: number;
    };

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Whole years since `dateKey` when it falls on today's month and day in a previous year, else
 * null. A 29 February comes back on 28 February in non-leap years (spec edge case).
 */
export function onThisDayYearsAgo(dateKey: string, today: string): number | null {
  const [date, now] = [CALENDAR_DATE.exec(dateKey), CALENDAR_DATE.exec(today)];
  if (!date || !now) return null;
  const years = Number(now[1]) - Number(date[1]);
  if (years < 1) return null;
  const [month, day] = [date[2], date[3]];
  if (month === now[2] && day === now[3]) return years;
  const leapDayOnTheEve =
    month === "02" &&
    day === "29" &&
    now[2] === "02" &&
    now[3] === "28" &&
    !isLeapYear(Number(now[1]));
  return leapDayOnTheEve ? years : null;
}

type Candidate = { entry: OnThisDayEntry; createdAt: string };

/** Favourites first, then the most recent year, then souvenirs before réalisations, newest first. */
function compareCandidates(a: Candidate, b: Candidate): number {
  const favouriteA = a.entry.kind === "souvenir" && a.entry.favourite ? 1 : 0;
  const favouriteB = b.entry.kind === "souvenir" && b.entry.favourite ? 1 : 0;
  if (favouriteA !== favouriteB) return favouriteB - favouriteA;
  if (a.entry.yearsAgo !== b.entry.yearsAgo) return a.entry.yearsAgo - b.entry.yearsAgo;
  if (a.entry.kind !== b.entry.kind) return a.entry.kind === "souvenir" ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.entry.id < b.entry.id ? -1 : 1;
}

/**
 * What resurfaces on `today`: live souvenirs and réalisations from the same day in prior years
 * (never this year), favourites first, then most recent year first, at most `limit`.
 */
export function listOnThisDay(input: {
  souvenirs: readonly Souvenir[];
  achievements: readonly Achievement[];
  today: string;
  limit?: number;
}): OnThisDayEntry[] {
  const candidates: Candidate[] = [];
  for (const souvenir of input.souvenirs) {
    if (souvenir.deletedAt !== null) continue;
    const yearsAgo = onThisDayYearsAgo(souvenir.occurredOn, input.today);
    if (yearsAgo === null) continue;
    candidates.push({
      createdAt: souvenir.createdAt,
      entry: {
        kind: "souvenir",
        id: souvenir.id,
        title: souvenir.title,
        body: souvenir.body,
        mood: souvenir.mood,
        place: souvenir.place,
        favourite: souvenir.favourite,
        links: souvenir.links,
        occurredOn: souvenir.occurredOn,
        yearsAgo,
      },
    });
  }
  for (const achievement of input.achievements) {
    if (achievement.deletedAt !== null) continue;
    const yearsAgo = onThisDayYearsAgo(achievement.earnedOn, input.today);
    if (yearsAgo === null) continue;
    candidates.push({
      createdAt: achievement.createdAt,
      entry: {
        kind: "achievement",
        id: achievement.id,
        title: achievement.title,
        body: achievement.body,
        occurredOn: achievement.earnedOn,
        yearsAgo,
      },
    });
  }
  return candidates
    .sort(compareCandidates)
    .slice(0, input.limit ?? ON_THIS_DAY_LIMIT)
    .map((candidate) => candidate.entry);
}

export type OnThisDayCard = { today: string; entries: OnThisDayEntry[] };

export type OnThisDayUseCases = {
  /** Today's calendar day (`YYYY-MM-DD`) in the récap time zone. */
  today(): string;
  /** Entries for today, ignoring the switch and the dismissal. */
  listOnThisDay(): Promise<OnThisDayEntry[]>;
  /** What the Aujourd'hui card shows: nothing when switched off or dismissed today. */
  loadCard(): Promise<OnThisDayCard>;
  /** « Masquer pour aujourd'hui »: hidden for the rest of the calendar day, on this device. */
  dismissForToday(): Promise<void>;
  getPrefs(): Promise<MemoriesPrefs>;
  /** Réglages « Afficher Ce jour-là ». */
  setOnThisDayEnabled(enabled: boolean): Promise<MemoriesPrefs>;
  /** Fires on souvenir / réalisation changes and on preference or dismissal writes. */
  subscribe(listener: () => void): Unsubscribe;
};

export type OnThisDayDeps = {
  souvenirs: Pick<SouvenirStore, "list" | "subscribe">;
  achievements: Pick<AchievementStore, "list" | "subscribe">;
  device: MemoriesDeviceStore;
  now: () => number;
  timeZone?: string;
};

export function createOnThisDayUseCases(deps: OnThisDayDeps): OnThisDayUseCases {
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;
  const today = (): string => souvenirCalendarDay(deps.now(), timeZone);

  async function getPrefs(): Promise<MemoriesPrefs> {
    return { ...DEFAULT_MEMORIES_PREFS, ...(await deps.device.getPrefs()) };
  }

  async function list(day: string): Promise<OnThisDayEntry[]> {
    const [souvenirs, achievements] = await Promise.all([
      deps.souvenirs.list(),
      deps.achievements.list(),
    ]);
    return listOnThisDay({ souvenirs, achievements, today: day });
  }

  return {
    today,

    listOnThisDay: () => list(today()),

    async loadCard() {
      const day = today();
      const [prefs, dismissed] = await Promise.all([
        getPrefs(),
        deps.device.isOnThisDayDismissed(day),
      ]);
      if (!prefs.onThisDayEnabled || dismissed) return { today: day, entries: [] };
      return { today: day, entries: await list(day) };
    },

    async dismissForToday() {
      await deps.device.dismissOnThisDay(today(), new Date(deps.now()).toISOString());
    },

    getPrefs,

    async setOnThisDayEnabled(enabled) {
      const next = { ...(await getPrefs()), onThisDayEnabled: enabled };
      await deps.device.setPrefs(next);
      return next;
    },

    subscribe(listener) {
      const unsubscribes = [
        deps.souvenirs.subscribe(listener),
        deps.achievements.subscribe(listener),
        deps.device.subscribe(listener),
      ];
      return () => {
        for (const unsubscribe of unsubscribes) unsubscribe();
      };
    },
  };
}
