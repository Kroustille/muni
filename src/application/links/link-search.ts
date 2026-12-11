import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { Item } from "@/domain/item";
import type { Plant } from "@/domain/plant";
import type { Souvenir } from "@/domain/souvenir";
import type { CodeProject } from "@/domain/code-project";
import { normalizeText } from "@/domain/text";
import type { ItemRepository } from "@/application/ports/item-repository";
import type { SouvenirStore } from "@/application/ports/memories-growth-repositories";
import {
  itemSummary,
  plantSummary,
  souvenirSummary,
  workoutSummary,
  codeProjectSummary,
  type EntityRef,
  type LinkedKind,
  type LinkedSummary,
} from "./link-view";

/** A row of the shared LinkPicker (« Relier à… »). */
export type LinkCandidate = { ref: EntityRef; summary: LinkedSummary };

export type LinkSearchDeps = {
  souvenirs?: Pick<SouvenirStore, "list">;
  items?: Pick<ItemRepository, "query">;
  plants?: { list(): Promise<Plant[]> };
  workouts?: { list(): Promise<FitnessWorkoutLog[]> };
  /** Projets de code (020), with their last day of code; deleted ones are left out here. */
  codeProjects?: {
    list(): Promise<{ project: CodeProject; lastProgressOn: string | null }[]>;
  };
};

export type LinkSearchOptions = {
  /** Default 20 for an empty query (most recent first), 50 otherwise. */
  limit?: number;
};

export type LinkSearch = {
  /** Searches the user's whole local library for the given kinds; empty query → most recent. */
  search(
    query: string,
    kinds: readonly LinkedKind[],
    options?: LinkSearchOptions,
  ): Promise<LinkCandidate[]>;
};

type Indexed = LinkCandidate & { haystack: string[] };

// Courses and ideas (021 FR-064) are never linked.
const SEARCHABLE_ITEM = (item: Item): boolean =>
  item.type !== "shopping" && item.type !== "idea" && item.deletedAt === null;

function indexSouvenir(souvenir: Souvenir): Indexed {
  return {
    ref: { kind: "souvenir", id: souvenir.id },
    summary: souvenirSummary(souvenir),
    haystack: [souvenir.title, souvenir.place ?? ""],
  };
}

function indexItem(item: Item): Indexed {
  return {
    ref: { kind: "item", id: item.id },
    summary: itemSummary(item),
    haystack: [item.title, item.author ?? "", item.artist ?? "", item.director ?? ""],
  };
}

function compareNewest(a: LinkCandidate, b: LinkCandidate): number {
  const [da, db] = [a.summary.date ?? "", b.summary.date ?? ""];
  if (da !== db) return da < db ? 1 : -1;
  return a.summary.title.localeCompare(b.summary.title, "fr");
}

export function createLinkSearch(deps: LinkSearchDeps): LinkSearch {
  async function candidates(kind: LinkedKind): Promise<Indexed[]> {
    switch (kind) {
      case "souvenir":
        return deps.souvenirs ? (await deps.souvenirs.list()).map(indexSouvenir) : [];
      case "item":
        return deps.items ? (await deps.items.query()).filter(SEARCHABLE_ITEM).map(indexItem) : [];
      case "plant":
        return deps.plants
          ? (await deps.plants.list())
              .filter((plant) => plant.deletedAt === null)
              .map((plant) => ({
                ref: { kind: "plant" as const, id: plant.id },
                summary: plantSummary(plant),
                haystack: [plant.title],
              }))
          : [];
      case "fitness_workout":
        return deps.workouts
          ? (await deps.workouts.list())
              .filter((workout) => workout.deletedAt === null)
              .map((workout) => ({
                ref: { kind: "fitness_workout" as const, id: workout.id },
                summary: workoutSummary(workout),
                haystack: [workout.title],
              }))
          : [];
      case "code_project":
        return deps.codeProjects
          ? (await deps.codeProjects.list())
              .filter(({ project }) => project.deletedAt === null)
              .map(({ project, lastProgressOn }) => ({
                ref: { kind: "code_project" as const, id: project.id },
                summary: codeProjectSummary(project, lastProgressOn),
                haystack: [project.name],
              }))
          : [];
      default:
        return [];
    }
  }

  return {
    async search(query, kinds, options = {}) {
      const needle = normalizeText(query.trim());
      const limit = options.limit ?? (needle === "" ? 20 : 50);
      const all = (await Promise.all([...new Set(kinds)].map(candidates))).flat();
      return all
        .filter(
          (entry) =>
            needle === "" || entry.haystack.some((field) => normalizeText(field).includes(needle)),
        )
        .sort(compareNewest)
        .slice(0, limit)
        .map(({ ref, summary }) => ({ ref, summary }));
    },
  };
}
