import { describe, expect, it } from "vitest";

import {
  mergeMusicComposition,
  musicCompositionToWire,
  type MusicCompositionWire,
} from "@/domain/music-composition";
import {
  compositionSessionToWire,
  mergeCompositionSession,
  type CompositionSession,
  type CompositionSessionWire,
} from "@/domain/music-practice/composition-session";
import { buildComposition, buildSession, hlcAt } from "./fixtures";

/** A small seeded generator (mulberry32): the same cases on every run. */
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

function stop(
  base: CompositionSessionWire,
  device: string,
  stoppedAt: string,
  duration: number,
  counter = 0,
): CompositionSessionWire {
  const stamp = hlcAt(stoppedAt, counter, device);
  return {
    ...base,
    ended_at: stoppedAt,
    duration_minutes: duration,
    fields_updated_at: { ...base.fields_updated_at, ended_at: stamp, duration_minutes: stamp },
  };
}

/** Every order in which a server and two devices can see the two stops, merged pairwise. */
function interleavings(a: CompositionSessionWire, b: CompositionSessionWire) {
  return [
    mergeCompositionSession(a, b),
    mergeCompositionSession(b, a),
    mergeCompositionSession(mergeCompositionSession(a, b), a),
    mergeCompositionSession(b, mergeCompositionSession(a, b)),
    mergeCompositionSession(mergeCompositionSession(b, a), mergeCompositionSession(a, b)),
  ];
}

describe("two devices stop the same session (SC-004, research R7)", () => {
  const running = compositionSessionToWire(buildSession("running") as CompositionSession);

  it("the merged duration is always the one written with the merged stop", () => {
    const random = seeded(22);
    for (let run = 0; run < 500; run++) {
      const startMs = Date.parse(running.started_at!);
      const stopA = new Date(startMs + Math.floor(random() * 600) * 60_000).toISOString();
      const stopB = new Date(startMs + Math.floor(random() * 600) * 60_000).toISOString();
      const durationA = 1 + Math.floor(random() * 720);
      const durationB = 1 + Math.floor(random() * 720);
      // Same wall time now and then (two clocks agreeing to the millisecond).
      const sameStamp = random() < 0.2;
      const a = stop(running, "device-a", stopA, durationA, Math.floor(random() * 3));
      const b = stop(running, "device-b", sameStamp ? stopA : stopB, durationB, 0);
      const pairs = new Set<string>();
      for (const merged of interleavings(a, b)) {
        const pair = `${merged.ended_at}|${merged.duration_minutes}`;
        pairs.add(pair);
        expect([
          `${a.ended_at}|${a.duration_minutes}`,
          `${b.ended_at}|${b.duration_minutes}`,
        ]).toContain(pair);
        expect(merged.fields_updated_at.ended_at).toBe(merged.fields_updated_at.duration_minutes);
      }
      // Every interleaving converges on the same stop.
      expect(pairs.size).toBe(1);
    }
  });

  it("a note on one device and the objective answer on the other are both kept", () => {
    const later = (field: string, device: string) => hlcAt("2026-12-10T21:00:00.000Z", 0, device);
    const withNote: CompositionSessionWire = {
      ...running,
      note: "le break respire",
      fields_updated_at: { ...running.fields_updated_at, note: later("note", "device-a") },
    };
    const withAnswer: CompositionSessionWire = {
      ...running,
      objective_reached: true,
      fields_updated_at: {
        ...running.fields_updated_at,
        objective_reached: later("objective_reached", "device-b"),
      },
    };
    for (const merged of [
      mergeCompositionSession(withNote, withAnswer),
      mergeCompositionSession(withAnswer, withNote),
    ]) {
      expect(merged.note).toBe("le break respire");
      expect(merged.objective_reached).toBe(true);
    }
  });
});

describe("the composition's pairs converge (research R2, R3)", () => {
  const base = musicCompositionToWire(buildComposition("stage_mastering"));

  function release(device: string, at: string): MusicCompositionWire {
    const stamp = hlcAt(at, 0, device);
    return {
      ...base,
      stage: "released",
      released_on: "2026-12-09",
      status: "finished",
      finished_at: "2026-12-09",
      fields_updated_at: {
        ...base.fields_updated_at,
        stage: stamp,
        released_on: stamp,
        status: stamp,
        finished_at: stamp,
      },
    };
  }

  function backTo(stage: "mixing", device: string, at: string): MusicCompositionWire {
    const stamp = hlcAt(at, 0, device);
    return {
      ...base,
      stage,
      released_on: null,
      fields_updated_at: { ...base.fields_updated_at, stage: stamp, released_on: stamp },
    };
  }

  it("stage and release date come from one device, in every order", () => {
    const random = seeded(7);
    for (let run = 0; run < 200; run++) {
      const atA = new Date(
        Date.parse("2026-12-10T19:00:00.000Z") + Math.floor(random() * 5) * 1000,
      );
      const atB = new Date(
        Date.parse("2026-12-10T19:00:00.000Z") + Math.floor(random() * 5) * 1000,
      );
      const a = release("device-a", atA.toISOString());
      const b = backTo("mixing", "device-b", atB.toISOString());
      for (const merged of [mergeMusicComposition(a, b), mergeMusicComposition(b, a)]) {
        const pair = [merged.stage, merged.released_on];
        expect([
          ["released", "2026-12-09"],
          ["mixing", null],
        ]).toContainEqual(pair);
        // The status of « Sorti » stays (case 12 of the contract): only the stage moved back.
        expect(merged.status).toBe("finished");
      }
      expect(mergeMusicComposition(a, b).stage).toBe(mergeMusicComposition(b, a).stage);
    }
  });

  it("the checklist converges to the later write, as a whole", () => {
    const tickA: MusicCompositionWire = {
      ...base,
      checklist: { done: ["mastering.loudness"], own: [] },
      fields_updated_at: {
        ...base.fields_updated_at,
        checklist: hlcAt("2026-12-10T19:00:00.000Z", 0, "device-a"),
      },
    };
    const tickB: MusicCompositionWire = {
      ...base,
      checklist: { done: ["mastering.export"], own: [] },
      fields_updated_at: {
        ...base.fields_updated_at,
        checklist: hlcAt("2026-12-10T19:05:00.000Z", 0, "device-b"),
      },
    };
    expect(mergeMusicComposition(tickA, tickB).checklist).toEqual(tickB.checklist);
    expect(mergeMusicComposition(tickB, tickA).checklist).toEqual(tickB.checklist);
  });
});
