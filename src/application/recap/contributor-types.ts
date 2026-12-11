import type { ItemRepository } from "@/application/ports/item-repository";
import type { FitnessWorkoutRepository } from "@/application/ports/fitness-workout-repository";
import type { MusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import type { PlantsRecapRepository } from "@/application/ports/plants-recap-repository";
import type { CodeProjectsRecapRepository } from "@/application/ports/code-projects-recap-repository";

export type RecapDateRange = {
  startDate: string;
  endDate: string;
  timeZone: string;
};

export type RecapDeps = {
  /** Contributors only query items, so a snapshot of already-loaded items fits (Aujourd'hui). */
  items: Pick<ItemRepository, "query">;
  fitnessWorkouts: FitnessWorkoutRepository;
  musicPractice: MusicPracticeRecapRepository;
  plants: PlantsRecapRepository;
  /** Projets de code (020); without it the « Code » domain has no line. */
  codeProjects?: CodeProjectsRecapRepository;
};

export type DomainRecapContributor = {
  domainId: import("@/domain/recap").RecapDomainId;
  collectAchievements(
    deps: RecapDeps,
    range: RecapDateRange,
  ): Promise<import("@/domain/recap").RecapAchievement[]>;
};
