import type { AnnualGoalRepository } from "@/application/ports/annual-goal-repository";
import type { WatchGoal } from "@/domain/watch-goal";
import {
  createAnnualGoalSettings,
  type AnnualGoalSettingsUseCases,
} from "@/application/shared/annual-goal";

export type WatchSettingsDeps = {
  repository: AnnualGoalRepository<WatchGoal>;
  now: () => number;
};

export type WatchSettingsUseCases = AnnualGoalSettingsUseCases<WatchGoal>;

export function createWatchSettings(deps: WatchSettingsDeps): WatchSettingsUseCases {
  return createAnnualGoalSettings(deps);
}
