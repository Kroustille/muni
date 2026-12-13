import { describe, expect, it } from "vitest";

import {
  mergeMusicComposition,
  musicCompositionToWire,
  wireToMusicComposition,
  type MusicComposition,
} from "@/domain/music-composition";
import { addDays, daysBetween } from "@/domain/music-practice/composition-day";
import {
  STALL_AFTER_DAYS,
  STALL_REST_DAYS,
  STALL_SNOOZE_DAYS,
  lastActivityDay,
  pickFocusComposition,
  pickStallReminder,
  type StallDecision,
} from "@/domain/music-practice/composition-rules";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import {
  COMPOSITION_STAGES,
  compositionState,
  type CompositionStage,
} from "@/domain/music-practice/composition-stage";
import { buildMusicComposition } from "./fixtures";

/**
 * contracts/focus-and-stall-rules.md § 365-day simulation: two devices, each with its own copy,
 * syncing now and then with per-field LWW; every assertion of SC-005 over a seeded year.
 */

/** Seeded generator (mulberry32). */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const START = "2026-01-01";
const DAYS = 365;
const uuid = (prefix: number, index: number) =>
  `${String(prefix).padStart(8, "0")}-0000-4000-8000-${String(index).padStart(12, "0")}`;

type Device = {
  name: string;
  compositions: Map<string, MusicComposition>;
  sessions: Map<string, CompositionSession>;
  counter: number;
  /** Days this device showed a card, and which. */
  shown: Map<string, string>;
  /** The day of each claim this device wrote. */
  claims: string[];
};

type Server = {
  compositions: Map<string, MusicComposition>;
  sessions: Map<string, CompositionSession>;
};

function stamp(device: Device, day: string, hour: number): string {
  device.counter += 1;
  const wall = Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00.000Z`);
  return `${wall}-${device.counter}-${device.name}`;
}

function write(
  device: Device,
  id: string,
  patch: Partial<MusicComposition>,
  day: string,
  hour: number,
): void {
  const current = device.compositions.get(id)!;
  const at = stamp(device, day, hour);
  const fieldsUpdatedAt = { ...current.fieldsUpdatedAt };
  for (const key of Object.keys(patch)) fieldsUpdatedAt[key] = at;
  device.compositions.set(id, { ...current, ...patch, fieldsUpdatedAt });
}

function merge(a: MusicComposition, b: MusicComposition): MusicComposition {
  return wireToMusicComposition(
    mergeMusicComposition(musicCompositionToWire(a), musicCompositionToWire(b)),
  );
}

/** Push then pull, per-field LWW for compositions, sessions merged by id. */
function sync(device: Device, server: Server): void {
  for (const [id, row] of device.compositions) {
    const remote = server.compositions.get(id);
    server.compositions.set(id, remote === undefined ? row : merge(remote, row));
  }
  for (const [id, row] of device.sessions) server.sessions.set(id, row);
  for (const [id, row] of server.compositions) {
    const local = device.compositions.get(id);
    device.compositions.set(id, local === undefined ? row : merge(local, row));
  }
  for (const [id, row] of server.sessions) device.sessions.set(id, row);
}

function decide(device: Device, today: string) {
  const compositions = [...device.compositions.values()];
  const sessions = [...device.sessions.values()];
  const focus = pickFocusComposition({ today, compositions, sessions });
  const focusId = focus.kind === "none" ? null : focus.compositionId;
  const stall = pickStallReminder({ today, compositions, sessions, focusCompositionId: focusId });
  return { focusId, stall, compositions, sessions };
}

/** An independent reading of E1–E7, to check what the rule shows. */
function eligible(
  row: MusicComposition,
  sessions: readonly CompositionSession[],
  focusId: string | null,
  today: string,
): boolean {
  const own = sessions.filter((s) => s.compositionId === row.id && s.deletedAt === null);
  const state = compositionState(row, own.length > 0);
  const activity = lastActivityDay(row, own);
  return (
    row.deletedAt === null &&
    state.status === "in_progress" &&
    state.stage !== "idea" &&
    state.stage !== "released" &&
    row.id !== focusId &&
    row.focusPinnedAt === null &&
    !own.some((s) => s.startedAt !== null && s.endedAt === null) &&
    activity !== null &&
    daysBetween(activity, today) >= STALL_AFTER_DAYS &&
    (row.stallSnoozedUntil === null || row.stallSnoozedUntil <= today)
  );
}

function simulate(seed: number) {
  const random = generator(seed);
  const pickOne = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)]!;
  const stages: (CompositionStage | null)[] = [...COMPOSITION_STAGES, null];
  const statuses: MusicComposition["status"][] = [
    "in_progress",
    "in_progress",
    "in_progress",
    "in_progress",
    "paused",
    "finished",
    "archived",
    "idea",
  ];
  const before = addDays(START, -40);
  const seedStamp = `${Date.parse(`${before}T08:00:00.000Z`)}-0-seed`;
  const initial = Array.from({ length: 15 }, (_, index) =>
    buildMusicComposition({
      id: uuid(1, index + 1),
      title: `Morceau ${String.fromCharCode(65 + index)}`,
      status: pickOne(statuses),
      stage: pickOne(stages),
      fieldsUpdatedAt: { title: seedStamp, status: seedStamp, stage: seedStamp },
    }),
  );
  const device = (name: string): Device => ({
    name,
    compositions: new Map(initial.map((row) => [row.id, row])),
    sessions: new Map(),
    counter: 0,
    shown: new Map(),
    claims: [],
  });
  const devices = [device("A"), device("B")];
  const server: Server = { compositions: new Map(), sessions: new Map() };
  let sessionCount = 0;
  const violations: string[] = [];

  const addSession = (target: Device, compositionId: string, day: string, hour: number) => {
    sessionCount += 1;
    const id = uuid(2, sessionCount);
    const at = stamp(target, day, hour);
    target.sessions.set(id, {
      id,
      compositionId,
      date: day,
      startedAt: null,
      endedAt: null,
      durationMinutes: 60,
      objective: null,
      objectiveReached: null,
      stage: null,
      approach: null,
      note: null,
      deletedAt: null,
      fieldsUpdatedAt: { compositionId: at, date: at, durationMinutes: at },
    });
    const row = target.compositions.get(compositionId)!;
    if (row.lastWorkedAt === null || row.lastWorkedAt < day) {
      write(target, compositionId, { lastWorkedAt: day }, day, hour);
    }
  };

  for (let index = 0; index < DAYS; index += 1) {
    const today = addDays(START, index);

    // Each device opens Aujourd'hui with probability 0.6, sometimes once more later that day
    // (after another sync, maybe), so a card could change within a day if the rule let it.
    const opens = devices.flatMap((current) =>
      random() < 0.6 ? (random() < 0.3 ? [current, current] : [current]) : [],
    );
    for (const [order, current] of opens.entries()) {
      const hour = 7 + order * 3 + Math.floor(random() * 3);
      if (random() < 0.7) sync(current, server);
      const { focusId, stall, compositions, sessions } = decide(current, today);
      if (stall.kind !== "show") continue;

      const shownId = stall.compositionId;
      const shown = current.compositions.get(shownId)!;
      const previous = current.shown.get(today);
      if (previous !== undefined && previous !== shownId) {
        violations.push(`${today} ${current.name}: two cards (${previous}, ${shownId})`);
      }
      current.shown.set(today, shownId);
      if (!eligible(shown, sessions, focusId, today)) {
        violations.push(`${today} ${current.name}: card about an ineligible ${shownId}`);
      }

      if (stall.claim) {
        const known = compositions
          .map((row) => row.stallRemindedOn)
          .filter((day): day is string => day !== null)
          .sort()
          .at(-1);
        if (known !== undefined && daysBetween(known, today) < STALL_REST_DAYS) {
          violations.push(
            `${today} ${current.name}: claim ${daysBetween(known, today)} days after ${known}`,
          );
        }
        const last = compositions
          .filter((row) => row.stallRemindedOn !== null)
          .sort((a, b) =>
            a.stallRemindedOn !== b.stallRemindedOn
              ? a.stallRemindedOn! < b.stallRemindedOn!
                ? 1
                : -1
              : a.id < b.id
                ? -1
                : 1,
          )[0];
        const candidates = compositions.filter((row) => eligible(row, sessions, focusId, today));
        if (last !== undefined && shownId === last.id && candidates.length > 1) {
          violations.push(`${today} ${current.name}: ${shownId} reminded last while others wait`);
        }
        write(current, shownId, { stallRemindedOn: today }, today, hour);
        current.claims.push(today);
      }

      const answer = random();
      if (answer < 0.4) {
        write(
          current,
          shownId,
          { stallSnoozedUntil: addDays(today, STALL_SNOOZE_DAYS) },
          today,
          hour,
        );
      } else if (answer < 0.5) {
        write(current, shownId, { status: "paused", focusPinnedAt: null }, today, hour);
      } else if (answer < 0.7) {
        addSession(current, shownId, today, hour);
      }
    }

    // The rest of life, on either device.
    const actor = pickOne(devices);
    const live = [...actor.compositions.values()].filter((row) => row.deletedAt === null);
    if (random() < 0.3) addSession(actor, pickOne(live).id, today, 21);
    if (random() < 0.05) {
      write(actor, pickOne(live).id, { stage: pickOne(COMPOSITION_STAGES) }, today, 21);
    }
    if (random() < 0.02) {
      const target = pickOne(live);
      if (target.focusPinnedAt !== null) {
        write(actor, target.id, { focusPinnedAt: null }, today, 21);
      } else if (compositionState(target).status === "in_progress") {
        for (const other of live) {
          if (other.focusPinnedAt !== null)
            write(actor, other.id, { focusPinnedAt: null }, today, 21);
        }
        write(actor, target.id, { focusPinnedAt: `${today}T20:00:00.000Z` }, today, 21);
      }
    }
    if (index % 60 === 59) {
      const paused = live.find((row) => row.status === "paused");
      if (paused !== undefined) write(actor, paused.id, { status: "in_progress" }, today, 21);
    }
  }

  // A final sync on both: the same rows, hence the same decision.
  sync(devices[0]!, server);
  sync(devices[1]!, server);
  sync(devices[0]!, server);
  const last = addDays(START, DAYS);
  const finals: StallDecision[] = devices.map((current) => decide(current, last).stall);

  return { devices, violations, finals };
}

describe("stall reminder over a simulated year (SC-005)", () => {
  it.each([1, 22, 2026])(
    "seed %i: never two cards a day, never too close, never the wrong one",
    (seed) => {
      const { devices, violations, finals } = simulate(seed);
      expect(violations).toEqual([]);
      // Each device claims at most once a day and never twice within the rest window.
      for (const current of devices) {
        expect(new Set(current.claims).size).toBe(current.claims.length);
        for (let index = 1; index < current.claims.length; index += 1) {
          expect(
            daysBetween(current.claims[index - 1]!, current.claims[index]!),
          ).toBeGreaterThanOrEqual(STALL_REST_DAYS);
        }
      }
      // The year actually showed cards on both devices.
      expect(devices.every((current) => current.shown.size > 5)).toBe(true);
      expect(finals[0]).toEqual(finals[1]);
    },
  );
});
