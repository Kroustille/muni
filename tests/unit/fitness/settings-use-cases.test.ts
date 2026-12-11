import { describe, expect, it } from "vitest";

import { createFitnessSettingsUseCases } from "@/application/fitness/settings";
import {
  FITNESS_SETTINGS_SINGLETON_ID,
  defaultFitnessUserSettings,
  fitnessUserSettingsToWire,
  mergeFitnessUserSettings,
  suggestionsEnabled,
  type FitnessUserSettings,
} from "@/domain/fitness/workout-log";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

function setup(device = "device-a", start = 1_000) {
  let row: FitnessUserSettings | undefined;
  const writes: FitnessUserSettings[] = [];
  const settings = {
    get: async () => row,
    upsert: async (next: FitnessUserSettings) => {
      row = next;
      writes.push(next);
      return next;
    },
    subscribe: () => () => undefined,
    outbox: async () => [],
    clearOutbox: async () => undefined,
  };
  const meta = new InMemoryItemRepository().meta;
  void meta.set("deviceId", device);
  let clock = start;
  const uc = createFitnessSettingsUseCases({
    settings,
    meta,
    idGenerator: { newId: () => "unused" },
    now: () => (clock += 1),
  });
  return { uc, writes, read: () => row };
}

describe("fitness settings use cases (A3)", () => {
  it("stamps each setting it changes, starting from the defaults", async () => {
    const { uc, read } = setup();

    await uc.updateSettings({ chargeUnit: "lb" });

    expect(read()).toMatchObject({
      id: FITNESS_SETTINGS_SINGLETON_ID,
      chargeUnit: "lb",
      adherenceTrackingEnabled: false,
    });
    expect(Object.keys(read()!.fieldsUpdatedAt)).toEqual(["chargeUnit"]);
  });

  it("lets a setting switched back win the merge with the value it replaced", async () => {
    const { uc, read } = setup();
    await uc.updateSettings({ chargeUnit: "lb", adherenceTrackingEnabled: true });
    const server = fitnessUserSettingsToWire(read()!);

    await uc.updateSettings({ chargeUnit: "kg", adherenceTrackingEnabled: false });

    const merged = mergeFitnessUserSettings(fitnessUserSettingsToWire(read()!), server);
    expect(merged).toMatchObject({ charge_unit: "kg", adherence_tracking_enabled: false });
    // The other way round too: the server keeps the later choice.
    const atServer = mergeFitnessUserSettings(server, fitnessUserSettingsToWire(read()!));
    expect(atServer).toMatchObject({ charge_unit: "kg", adherence_tracking_enabled: false });
  });

  it("saves a whole row by stamping only the settings that changed", async () => {
    const { uc, read, writes } = setup();
    await uc.updateSettings({ adherenceTrackingEnabled: true });
    const adherenceStamp = read()!.fieldsUpdatedAt.adherenceTrackingEnabled;

    await uc.saveSettings({ ...read()!, chargeUnit: "lb" });

    expect(read()).toMatchObject({ chargeUnit: "lb", adherenceTrackingEnabled: true });
    expect(read()!.fieldsUpdatedAt.adherenceTrackingEnabled).toBe(adherenceStamp);
    expect(read()!.fieldsUpdatedAt.chargeUnit).toBeDefined();

    const count = writes.length;
    await uc.saveSettings({ ...read()! });
    expect(writes).toHaveLength(count);
  });

  it("keeps an unstamped default from overriding a setting chosen on another device", async () => {
    const { uc, read } = setup("device-b");
    await uc.updateSettings({ adherenceMinWorkoutsPerWeek: 3 });
    const local = fitnessUserSettingsToWire(read()!);
    const other = fitnessUserSettingsToWire({
      ...defaultFitnessUserSettings(),
      chargeUnit: "lb",
      fieldsUpdatedAt: { chargeUnit: "500-0-device-a" },
    });

    expect(mergeFitnessUserSettings(local, other)).toMatchObject({
      charge_unit: "lb",
      adherence_min_workouts_per_week: 3,
    });
  });
});

describe("progression suggestions setting (T1920)", () => {
  it("stamps only progressionSuggestionsEnabled when it alone changes", async () => {
    const { uc, read } = setup();
    await uc.updateSettings({ chargeUnit: "kg" });
    const before = { ...read()!.fieldsUpdatedAt };

    await uc.updateSettings({ progressionSuggestionsEnabled: false });

    expect(read()!.progressionSuggestionsEnabled).toBe(false);
    expect(read()!.fieldsUpdatedAt.chargeUnit).toBe(before.chargeUnit);
    expect(Object.keys(read()!.fieldsUpdatedAt).sort()).toEqual([
      "chargeUnit",
      "progressionSuggestionsEnabled",
    ]);
  });

  it("is on when no row exists, and on for a row written before 019", () => {
    expect(defaultFitnessUserSettings().progressionSuggestionsEnabled).toBe(true);
    expect(suggestionsEnabled(undefined)).toBe(true);
    const legacy = { ...defaultFitnessUserSettings() };
    delete legacy.progressionSuggestionsEnabled;
    expect(suggestionsEnabled(legacy)).toBe(true);
    expect(suggestionsEnabled({ progressionSuggestionsEnabled: false })).toBe(false);
  });

  it("switched off then on wins the merge with the value it replaced", async () => {
    const { uc, read } = setup();
    await uc.updateSettings({ progressionSuggestionsEnabled: false });
    const server = fitnessUserSettingsToWire(read()!);
    await uc.updateSettings({ progressionSuggestionsEnabled: true });
    const merged = mergeFitnessUserSettings(fitnessUserSettingsToWire(read()!), server);
    expect(merged.progression_suggestions_enabled).toBe(true);
  });

  it("keeps the server value when an older row has no such field, whatever the stamps", () => {
    const server = fitnessUserSettingsToWire({
      ...defaultFitnessUserSettings(),
      progressionSuggestionsEnabled: false,
      fieldsUpdatedAt: { progressionSuggestionsEnabled: "1000-0-a" },
    });
    // A client from before 019: no value, and a later stamp on another field.
    const older = fitnessUserSettingsToWire({
      ...defaultFitnessUserSettings(),
      chargeUnit: "lb",
      fieldsUpdatedAt: { chargeUnit: "2000-0-b" },
    });
    delete (older as Record<string, unknown>).progression_suggestions_enabled;

    for (const merged of [
      mergeFitnessUserSettings(older, server),
      mergeFitnessUserSettings(server, older),
    ]) {
      expect(merged.progression_suggestions_enabled).toBe(false);
      expect(merged.charge_unit).toBe("lb");
      expect(merged.fields_updated_at.progression_suggestions_enabled).toBe("1000-0-a");
    }

    // With no stamp on either side, the stored value still stays.
    const unstamped = { ...server, fields_updated_at: {} };
    expect(mergeFitnessUserSettings(older, unstamped).progression_suggestions_enabled).toBe(false);
    // Even when the older row claims a stamp it once held (it holds no value).
    const claiming = {
      ...older,
      fields_updated_at: { progression_suggestions_enabled: "3000-0-c" },
    };
    expect(mergeFitnessUserSettings(claiming, server).progression_suggestions_enabled).toBe(false);
  });
});
