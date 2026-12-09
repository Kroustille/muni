import { describe, expect, it, vi } from "vitest";

import {
  createOnThisDayUseCases,
  isLeapYear,
  listOnThisDay,
  onThisDayYearsAgo,
} from "@/application/memories-growth/on-this-day";
import type { MemoriesDeviceStore, MemoriesPrefs } from "@/application/ports/memories-device-store";
import type { Achievement } from "@/domain/achievement";
import type { Souvenir } from "@/domain/souvenir";
import { buildAchievement, buildSouvenir } from "./fixtures";

let counter = 0;
const uuid = (): string => `b0000000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`;

const souvenir = (occurredOn: string, overrides: Partial<Souvenir> = {}): Souvenir =>
  buildSouvenir({ id: uuid(), occurredOn, title: `Souvenir ${occurredOn}`, ...overrides });

const achievement = (earnedOn: string, overrides: Partial<Achievement> = {}): Achievement =>
  buildAchievement({ id: uuid(), earnedOn, title: `Réalisation ${earnedOn}`, ...overrides });

const titles = (entries: { title: string }[]) => entries.map((entry) => entry.title);

describe("onThisDayYearsAgo", () => {
  it("matches the same month and day in a previous year only", () => {
    expect(onThisDayYearsAgo("2025-12-09", "2026-12-09")).toBe(1);
    expect(onThisDayYearsAgo("2019-12-09", "2026-12-09")).toBe(7);
    expect(onThisDayYearsAgo("2026-12-09", "2026-12-09")).toBeNull();
    expect(onThisDayYearsAgo("2027-12-09", "2026-12-09")).toBeNull();
    expect(onThisDayYearsAgo("2025-12-08", "2026-12-09")).toBeNull();
    expect(onThisDayYearsAgo("2025-11-09", "2026-12-09")).toBeNull();
    expect(onThisDayYearsAgo("not a date", "2026-12-09")).toBeNull();
  });

  it("brings 29 February back on 28 February in non-leap years", () => {
    expect(onThisDayYearsAgo("2024-02-29", "2025-02-28")).toBe(1);
    expect(onThisDayYearsAgo("2024-02-29", "2027-02-28")).toBe(3);
    expect(onThisDayYearsAgo("2024-02-29", "2028-02-29")).toBe(4);
    // In a leap year, 29 February is tomorrow: not shown on the 28th.
    expect(onThisDayYearsAgo("2024-02-29", "2028-02-28")).toBeNull();
    expect(onThisDayYearsAgo("2025-02-28", "2027-02-28")).toBe(2);
    expect(onThisDayYearsAgo("2024-02-29", "2025-03-01")).toBeNull();
  });

  it("knows leap years", () => {
    expect([2024, 2000, 2028].map(isLeapYear)).toEqual([true, true, true]);
    expect([2025, 1900, 2100].map(isLeapYear)).toEqual([false, false, false]);
  });
});

describe("listOnThisDay", () => {
  const today = "2026-12-09";

  it("lists souvenirs and réalisations of prior years, most recent year first", () => {
    const entries = listOnThisDay({
      souvenirs: [souvenir("2023-12-09"), souvenir("2025-12-09"), souvenir("2026-12-09")],
      achievements: [achievement("2024-12-09")],
      today,
    });
    expect(titles(entries)).toEqual([
      "Souvenir 2025-12-09",
      "Réalisation 2024-12-09",
      "Souvenir 2023-12-09",
    ]);
    expect(entries.map((entry) => entry.yearsAgo)).toEqual([1, 2, 3]);
    expect(entries[0]).toMatchObject({ kind: "souvenir", favourite: false });
    expect(entries[1]).toMatchObject({ kind: "achievement", occurredOn: "2024-12-09" });
  });

  it("shows at most 3, favourites first", () => {
    const entries = listOnThisDay({
      souvenirs: [
        souvenir("2025-12-09"),
        souvenir("2024-12-09"),
        souvenir("2023-12-09"),
        souvenir("2018-12-09", { favourite: true, title: "Favori ancien" }),
      ],
      achievements: [],
      today,
    });
    expect(titles(entries)).toEqual([
      "Favori ancien",
      "Souvenir 2025-12-09",
      "Souvenir 2024-12-09",
    ]);
  });

  it("puts souvenirs before réalisations of the same year, then the newest souvenir", () => {
    const entries = listOnThisDay({
      souvenirs: [
        souvenir("2025-12-09", { title: "Matin", createdAt: "2025-12-09T08:00:00.000Z" }),
        souvenir("2025-12-09", { title: "Soir", createdAt: "2025-12-09T20:00:00.000Z" }),
      ],
      achievements: [achievement("2025-12-09", { title: "Premier livre lu" })],
      today,
      limit: 5,
    });
    expect(titles(entries)).toEqual(["Soir", "Matin", "Premier livre lu"]);
  });

  it("ignores deleted souvenirs and réalisations", () => {
    const deletedAt = "2026-01-01T00:00:00.000Z";
    const entries = listOnThisDay({
      souvenirs: [souvenir("2025-12-09", { deletedAt })],
      achievements: [achievement("2025-12-09", { deletedAt })],
      today,
    });
    expect(entries).toEqual([]);
  });

  it("surfaces a 29 February souvenir on 28 February of a non-leap year", () => {
    const entries = listOnThisDay({
      souvenirs: [souvenir("2024-02-29", { title: "Jour bissextile" }), souvenir("2025-02-28")],
      achievements: [],
      today: "2027-02-28",
    });
    expect(titles(entries)).toEqual(["Souvenir 2025-02-28", "Jour bissextile"]);
    expect(entries.map((entry) => entry.yearsAgo)).toEqual([2, 3]);
  });
});

class MemoryDevice implements MemoriesDeviceStore {
  prefs: MemoriesPrefs | undefined;
  dismissed = new Set<string>();
  filter: unknown;
  readonly listeners = new Set<() => void>();
  private notify() {
    for (const listener of this.listeners) listener();
  }
  async getPrefs() {
    return this.prefs;
  }
  async setPrefs(prefs: MemoriesPrefs) {
    this.prefs = prefs;
    this.notify();
  }
  async isOnThisDayDismissed(day: string) {
    return this.dismissed.has(day);
  }
  async dismissOnThisDay(day: string) {
    this.dismissed = new Set([day]);
    this.notify();
  }
  async getTimelineFilter() {
    return this.filter;
  }
  async setTimelineFilter(filter: unknown) {
    this.filter = filter;
    this.notify();
  }
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

function store<T extends { deletedAt: string | null }>(rows: T[]) {
  const listeners = new Set<() => void>();
  return {
    listeners,
    list: async () => rows.filter((row) => row.deletedAt === null),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function setup(nowMs = Date.UTC(2026, 11, 9, 9, 0)) {
  let now = nowMs;
  const device = new MemoryDevice();
  const souvenirs = store([souvenir("2025-12-09", { title: "Marché de Noël" })]);
  const achievements = store<Achievement>([]);
  const useCases = createOnThisDayUseCases({
    souvenirs,
    achievements,
    device,
    now: () => now,
  });
  return { useCases, device, souvenirs, achievements, setNow: (ms: number) => (now = ms) };
}

describe("OnThisDayUseCases", () => {
  it("loads today's card", async () => {
    const { useCases } = setup();
    const card = await useCases.loadCard();
    expect(card.today).toBe("2026-12-09");
    expect(titles(card.entries)).toEqual(["Marché de Noël"]);
    expect(titles(await useCases.listOnThisDay())).toEqual(["Marché de Noël"]);
  });

  it("hides the card for the rest of the day once dismissed, and shows it again the next year", async () => {
    const { useCases, device, setNow } = setup();
    await useCases.dismissForToday();
    expect(device.dismissed).toEqual(new Set(["2026-12-09"]));
    expect((await useCases.loadCard()).entries).toEqual([]);
    // Still listed (the dismissal only concerns the card).
    expect(await useCases.listOnThisDay()).toHaveLength(1);

    setNow(Date.UTC(2027, 11, 9, 9, 0));
    expect(titles((await useCases.loadCard()).entries)).toEqual(["Marché de Noël"]);
  });

  it("never shows the card when Ce jour-là is switched off", async () => {
    const { useCases, device } = setup();
    expect(await useCases.getPrefs()).toEqual({ onThisDayEnabled: true });

    expect(await useCases.setOnThisDayEnabled(false)).toEqual({ onThisDayEnabled: false });
    expect(device.prefs).toEqual({ onThisDayEnabled: false });
    expect((await useCases.loadCard()).entries).toEqual([]);

    await useCases.setOnThisDayEnabled(true);
    expect((await useCases.loadCard()).entries).toHaveLength(1);
  });

  it("uses the Paris calendar day", async () => {
    // 23:30 UTC on 8 Dec is already 9 Dec in Paris.
    const { useCases } = setup(Date.UTC(2026, 11, 8, 23, 30));
    expect(useCases.today()).toBe("2026-12-09");
  });

  it("notifies on souvenir, réalisation and device changes", async () => {
    const { useCases, souvenirs, achievements, device } = setup();
    const listener = vi.fn();
    const unsubscribe = useCases.subscribe(listener);
    for (const notify of [...souvenirs.listeners, ...achievements.listeners]) notify();
    await useCases.dismissForToday();
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    expect(souvenirs.listeners.size + achievements.listeners.size + device.listeners.size).toBe(0);
  });
});
