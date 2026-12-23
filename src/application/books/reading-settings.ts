import type { AnnualGoalRepository } from "@/application/ports/annual-goal-repository";
import type { ReadingGoal } from "@/domain/reading-goal";
import {
  createAnnualGoalSettings,
  type AnnualGoalSettingsUseCases,
} from "@/application/shared/annual-goal";

export type ReadingSettingsDeps = {
  repository: AnnualGoalRepository<ReadingGoal>;
  now: () => number;
};

export type ReadingSettingsUseCases = AnnualGoalSettingsUseCases<ReadingGoal>;

export function createReadingSettings(deps: ReadingSettingsDeps): ReadingSettingsUseCases {
  return createAnnualGoalSettings(deps);
}
