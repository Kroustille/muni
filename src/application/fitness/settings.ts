import type { FitnessSettingsRepository } from "@/application/ports/fitness-settings-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import {
  defaultFitnessUserSettings,
  fitnessUserSettingsSchema,
  type FitnessUserSettings,
} from "@/domain/fitness/workout-log";
import { createFitnessHlc } from "./hlc";

/** The settings a person changes; each one syncs on its own (per-field last writer wins). */
export type FitnessSettingsPatch = Partial<
  Pick<
    FitnessUserSettings,
    | "chargeUnit"
    | "adherenceTrackingEnabled"
    | "adherenceMinWorkoutsPerWeek"
    | "progressionSuggestionsEnabled"
  >
>;

const SETTING_FIELDS = [
  "chargeUnit",
  "adherenceTrackingEnabled",
  "adherenceMinWorkoutsPerWeek",
  "progressionSuggestionsEnabled",
] as const satisfies readonly (keyof FitnessSettingsPatch)[];

export type FitnessSettingsUseCases = {
  getSettings(): Promise<FitnessUserSettings | undefined>;
  /** Writes the given settings, each stamped through the HLC clock like any synced field. */
  updateSettings(patch: FitnessSettingsPatch): Promise<FitnessUserSettings>;
  /** Writes a whole row as edited: only the settings that differ from the stored ones change. */
  saveSettings(settings: FitnessUserSettings): Promise<FitnessUserSettings>;
};

export function createFitnessSettingsUseCases(deps: {
  settings: FitnessSettingsRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
}): FitnessSettingsUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  async function stored(): Promise<FitnessUserSettings> {
    return (await deps.settings.get()) ?? defaultFitnessUserSettings();
  }

  async function write(patch: FitnessSettingsPatch): Promise<FitnessUserSettings> {
    const current = await stored();
    const changed = SETTING_FIELDS.filter((field) => patch[field] !== undefined);
    if (changed.length === 0) return current;
    // Without a stamp the server merge compared the values, so « lb » and « on » always won.
    const stamp = await hlc.nextFieldStamp();
    const next: Record<string, unknown> = { ...current };
    const fieldsUpdatedAt = { ...current.fieldsUpdatedAt };
    for (const field of changed) {
      next[field] = patch[field];
      fieldsUpdatedAt[field] = stamp;
    }
    next.fieldsUpdatedAt = fieldsUpdatedAt;
    return deps.settings.upsert(fitnessUserSettingsSchema.parse(next) as FitnessUserSettings);
  }

  return {
    getSettings: () => deps.settings.get(),

    updateSettings: (patch) => serialized(() => write(patch)),

    saveSettings: (settings) =>
      serialized(async () => {
        const current = await stored();
        const patch: Record<string, unknown> = {};
        for (const field of SETTING_FIELDS) {
          if (settings[field] !== current[field]) patch[field] = settings[field];
        }
        return write(patch as FitnessSettingsPatch);
      }),
  };
}
