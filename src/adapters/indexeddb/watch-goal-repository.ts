import type { AnnualGoalRepository } from "@/application/ports/annual-goal-repository";
import type { WatchGoal } from "@/domain/watch-goal";
import { watchGoalSchema } from "@/domain/watch-goal";
import { createIndexedDbAnnualGoalRepository } from "./annual-goal-repository";
import type { MuniDb } from "./db";

const STORAGE_KEY = "watchGoals" as const;

export function createIndexedDbWatchGoalRepository(db: MuniDb): AnnualGoalRepository<WatchGoal> {
  return createIndexedDbAnnualGoalRepository<WatchGoal>(db, STORAGE_KEY, watchGoalSchema);
}
