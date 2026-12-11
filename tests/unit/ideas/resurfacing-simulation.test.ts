import { describe, expect, it } from "vitest";

import {
  MIN_AGE_DAYS,
  PREFERRED_MAX_AGE_DAYS,
  REPEAT_GAP_DAYS,
  RESURFACE_EVERY_DAYS,
  SNOOZE_DAYS,
  pickResurfacedIdea,
  type ResurfaceCandidate,
} from "@/domain/ideas/resurfacing";

import { addDays } from "./fixtures";

/**
 * 021 T2135 (SC-007): a seeded year of Aujourd'hui openings on two devices, and two devices that
 * each claim an idea offline on the same day.
 */

/** mulberry32: a small seeded generator, so every run draws the same year. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Field = "status" | "deletedAt" | "resurfacedOn" | "snoozedUntil";

/** One device's copy of an idea: the candidate fields, each with a last-writer-wins stamp. */
type Copy = { idea: ResurfaceCandidate; stamps: Record<Field, number> };
type Device = Map<string, Copy>;

let clock = 0;

function write(device: Device, id: string, field: Field, value: string | null): void {
  const copy = device.get(id);
  if (copy === undefined) throw new Error(`unknown idea ${id}`);
  clock += 1;
  copy.idea = { ...copy.idea, [field]: value };
  copy.stamps = { ...copy.stamps, [field]: clock };
}

/** Per-field LWW merge of `from` into `into` (the item merge, reduced to these fields). */
function pull(into: Device, from: Device): void {
  for (const [id, theirs] of from) {
    const mine = into.get(id);
    if (mine === undefined) {
      into.set(id, { idea: { ...theirs.idea }, stamps: { ...theirs.stamps } });
      continue;
    }
    for (const field of Object.keys(theirs.stamps) as Field[]) {
      if (theirs.stamps[field] > mine.stamps[field]) {
        mine.idea = { ...mine.idea, [field]: theirs.idea[field] };
        mine.stamps = { ...mine.stamps, [field]: theirs.stamps[field] };
      }
    }
  }
}

function sync(a: Device, b: Device): void {
  pull(a, b);
  pull(b, a);
}

function ideasOf(device: Device): ResurfaceCandidate[] {
  return [...device.values()].map((copy) => copy.idea);
}

function days(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

function visible(idea: ResurfaceCandidate, day: string): boolean {
  return (
    (idea.status === "open" || idea.status === null) &&
    idea.deletedAt === null &&
    (idea.snoozedUntil === null || idea.snoozedUntil <= day)
  );
}

/** Test oracle: the ideas step 3 of the rule keeps (eligible on `day`). */
function eligible(ideas: readonly ResurfaceCandidate[], day: string): ResurfaceCandidate[] {
  return ideas.filter(
    (idea) =>
      visible(idea, day) &&
      days(idea.notedOn, day) >= MIN_AGE_DAYS &&
      (idea.resurfacedOn === null || days(idea.resurfacedOn, day) >= REPEAT_GAP_DAYS),
  );
}

function newIdea(id: string, notedOn: string): Copy {
  return {
    idea: {
      id,
      createdAt: `${notedOn}T09:00:00.000Z`,
      notedOn,
      status: "open",
      deletedAt: null,
      resurfacedOn: null,
      snoozedUntil: null,
    },
    stamps: { status: 0, deletedAt: 0, resurfacedOn: 0, snoozedUntil: 0 },
  };
}

type Answer = "none" | "realize" | "archive" | "later" | "undo";

function drawAnswer(random: () => number): Answer {
  const r = random();
  if (r < 0.45) return "none";
  if (r < 0.57) return "realize";
  if (r < 0.65) return "archive";
  if (r < 0.85) return "later";
  return "undo";
}

function answer(device: Device, id: string, day: string, what: Answer): void {
  const copy = device.get(id)!;
  switch (what) {
    case "realize":
      write(device, id, "status", "realized");
      return;
    case "archive":
      write(device, id, "status", "archived");
      return;
    case "later":
      write(device, id, "snoozedUntil", addDays(day, SNOOZE_DAYS));
      return;
    case "undo": {
      // « Plus tard » then « Annuler »: the previous value comes back.
      const previous = copy.idea.snoozedUntil;
      write(device, id, "snoozedUntil", addDays(day, SNOOZE_DAYS));
      write(device, id, "snoozedUntil", previous);
      return;
    }
    default:
      return;
  }
}

type Claim = { day: string; id: string; othersEligible: boolean };

function simulateYear(seed: number) {
  const random = seeded(seed);
  const start = "2026-01-01";
  const phone: Device = new Map();
  const computer: Device = new Map();
  const devices = [phone, computer];
  // 40 ideas spread over the year, on random days, noted on either device.
  const creationDays = Array.from({ length: 40 }, () => Math.floor(random() * 330)).sort(
    (a, b) => a - b,
  );
  const shownByDay = new Map<string, Set<string>>();
  const claims: Claim[] = [];
  const firstShown = new Map<string, string>();
  const violations: string[] = [];

  for (let offset = 0; offset < 365; offset += 1) {
    const day = addDays(start, offset);
    creationDays.forEach((created, index) => {
      if (created !== offset) return;
      const id = `idea-${String(index).padStart(2, "0")}`;
      const device = devices[index % 2]!;
      device.set(id, newIdea(id, day));
    });
    // The owner opens Aujourd'hui on most days, sometimes on both devices; they sync in between.
    const openings = random() < 0.15 ? 0 : random() < 0.7 ? 1 : 2;
    for (let opening = 0; opening < openings; opening += 1) {
      const device = devices[Math.floor(random() * 2)]!;
      const other = device === phone ? computer : phone;
      sync(device, other);
      const before = ideasOf(device);
      const decision = pickResurfacedIdea({ today: day, ideas: before });
      if (decision.kind === "show") {
        const shown = before.find((idea) => idea.id === decision.ideaId)!;
        if (!visible(shown, day)) violations.push(`${day}: ${shown.id} shown while not visible`);
        if (decision.claim) {
          const previous = [...claims].reverse().find((claim) => claim.id === shown.id);
          if (previous !== undefined && days(previous.day, day) < REPEAT_GAP_DAYS) {
            violations.push(`${day}: ${shown.id} again ${days(previous.day, day)} days later`);
          }
          const others = eligible(before, day).filter((idea) => idea.id !== shown.id);
          claims.push({ day, id: shown.id, othersEligible: others.length > 0 });
          write(device, shown.id, "resurfacedOn", day);
        }
        const set = shownByDay.get(day) ?? new Set<string>();
        set.add(shown.id);
        shownByDay.set(day, set);
        if (!firstShown.has(shown.id)) firstShown.set(shown.id, day);
        answer(device, shown.id, day, drawAnswer(random));
      }
      sync(device, other);
    }
  }

  const all = ideasOf(phone);
  return { shownByDay, claims, firstShown, violations, all, end: addDays(start, 364) };
}

describe("resurfacing over a simulated year (SC-007)", () => {
  for (const seed of [21, 2026, 777]) {
    describe(`seed ${seed}`, () => {
      const year = simulateYear(seed);

      it("shows ideas and keeps the rule's invariants", () => {
        expect(year.claims.length).toBeGreaterThan(20);
        expect(year.violations).toEqual([]);
      });

      it("never shows two different ideas on the same day", () => {
        for (const [day, ids] of year.shownByDay) expect([day, ids.size]).toEqual([day, 1]);
      });

      it("never brings the same idea back on the next resurfacing day while another was eligible", () => {
        for (let i = 1; i < year.claims.length; i += 1) {
          const previous = year.claims[i - 1]!;
          const claim = year.claims[i]!;
          if (claim.id === previous.id) expect(claim.othersEligible).toBe(false);
        }
      });

      it("keeps at least 3 days between two resurfacing days", () => {
        for (let i = 1; i < year.claims.length; i += 1) {
          expect(days(year.claims[i - 1]!.day, year.claims[i]!.day)).toBeGreaterThanOrEqual(
            RESURFACE_EVERY_DAYS,
          );
        }
      });

      it("shows every idea that stays open before it is 90 days old", () => {
        for (const idea of year.all) {
          if (days(idea.notedOn, year.end) < PREFERRED_MAX_AGE_DAYS) continue;
          const first = year.firstShown.get(idea.id);
          expect(first, idea.id).toBeDefined();
          expect(days(idea.notedOn, first!), idea.id).toBeLessThan(PREFERRED_MAX_AGE_DAYS);
        }
      });
    });
  }
});

describe("two devices offline on the same day", () => {
  it("each claims an idea; after one sync both show the same one, without a new claim", () => {
    const day = "2026-12-10";
    const phone: Device = new Map();
    const computer: Device = new Map();
    phone.set("idea-a", newIdea("idea-a", addDays(day, -40)));
    computer.set("idea-a", newIdea("idea-a", addDays(day, -40)));
    // Noted on the phone while both were offline: the computer has not seen it yet.
    phone.set("idea-c", newIdea("idea-c", addDays(day, -60)));

    const onPhone = pickResurfacedIdea({ today: day, ideas: ideasOf(phone) });
    const onComputer = pickResurfacedIdea({ today: day, ideas: ideasOf(computer) });
    expect(onPhone).toMatchObject({ kind: "show", ideaId: "idea-c", claim: true });
    expect(onComputer).toMatchObject({ kind: "show", ideaId: "idea-a", claim: true });
    write(phone, "idea-c", "resurfacedOn", day);
    write(computer, "idea-a", "resurfacedOn", day);

    sync(phone, computer);
    const phoneAfter = pickResurfacedIdea({ today: day, ideas: ideasOf(phone) });
    const computerAfter = pickResurfacedIdea({ today: day, ideas: ideasOf(computer) });
    expect(phoneAfter).toEqual(computerAfter);
    // Rule 1: of the two claimed ideas, the one noted first.
    expect(phoneAfter).toEqual({ kind: "show", ideaId: "idea-c", claim: false, ageDays: 60 });
  });
});
