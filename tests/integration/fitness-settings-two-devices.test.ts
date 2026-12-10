import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { defaultFitnessUserSettings } from "@/domain/fitness/workout-log";
import { startFitnessSyncServer, type FitnessSyncServer } from "../helpers/fitness-sync-devices";

/** A3: fitness settings sync per field, through the real routes, between two devices. */

let server: FitnessSyncServer;

beforeAll(async () => {
  server = await startFitnessSyncServer("settings@fitness.test");
});

afterAll(async () => {
  await server?.stop();
});

beforeEach(async () => {
  await server.clear();
});

describe("fitness settings across two devices (A3)", () => {
  it("brings a setting switched back on device A to device B", async () => {
    const a = await server.device("device-a");
    const b = await server.device("device-b");

    await a.fitness.upsertUserSettings({
      ...defaultFitnessUserSettings(),
      chargeUnit: "lb",
      adherenceTrackingEnabled: true,
    });
    await a.sync();
    await b.sync();
    expect(await b.fitness.getUserSettings()).toMatchObject({
      chargeUnit: "lb",
      adherenceTrackingEnabled: true,
    });

    // kg < lb and false < true: an unstamped merge compared the values and kept lb and on.
    const current = await a.fitness.getUserSettings();
    await a.fitness.upsertUserSettings({
      ...current!,
      chargeUnit: "kg",
      adherenceTrackingEnabled: false,
    });
    await a.sync();
    await b.sync();

    for (const side of [a, b]) {
      expect(await side.fitness.getUserSettings()).toMatchObject({
        chargeUnit: "kg",
        adherenceTrackingEnabled: false,
      });
    }
  });

  it("keeps the later edit of one setting and a setting changed on the other device", async () => {
    const a = await server.device("device-a");
    const b = await server.device("device-b");
    await a.fitness.updateUserSettings({ chargeUnit: "lb" });
    await a.sync();
    await b.sync();

    // B turns adherence on, then A switches back to kg on a copy without that change.
    await b.fitness.updateUserSettings({ adherenceTrackingEnabled: true });
    await a.fitness.updateUserSettings({ chargeUnit: "kg" });
    await b.sync();
    await a.sync();
    await b.sync();

    for (const side of [a, b]) {
      expect(await side.fitness.getUserSettings()).toMatchObject({
        chargeUnit: "kg",
        adherenceTrackingEnabled: true,
      });
    }
  });

  it("asks for a sync after a settings change", async () => {
    const a = await server.device("device-a");
    const before = a.localWrites();
    await a.fitness.upsertUserSettings({
      ...defaultFitnessUserSettings(),
      adherenceMinWorkoutsPerWeek: 3,
    });
    expect(a.localWrites()).toBeGreaterThan(before);
  });
});
