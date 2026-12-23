import type { AnnualGoalRepository } from "@/application/ports/annual-goal-repository";
import type { ReadingGoal } from "@/domain/reading-goal";
import { readingGoalSchema } from "@/domain/reading-goal";
import { createIndexedDbAnnualGoalRepository } from "./annual-goal-repository";
import type { MuniDb } from "./db";

const STORAGE_KEY = "readingGoals" as const;

export function createIndexedDbReadingGoalRepository(
  db: MuniDb,
): AnnualGoalRepository<ReadingGoal> {
  return createIndexedDbAnnualGoalRepository<ReadingGoal>(db, STORAGE_KEY, readingGoalSchema);
}
