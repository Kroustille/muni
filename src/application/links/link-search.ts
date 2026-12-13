import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { Item } from "@/domain/item";
import type { Plant } from "@/domain/plant";
import type { Souvenir } from "@/domain/souvenir";
import type { CodeProject } from "@/domain/code-project";
import type { NamedEntity } from "@/domain/named-entity";
import { normalizeText } from "@/domain/text";
import type { ItemRepository } from "@/application/ports/item-repository";
import type { SouvenirStore } from "@/application/ports/memories-growth-repositories";
import { entitySummary } from "@/application/people-places/item-edges";
import { rankByName } from "@/application/people-places/people-search";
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
  /** Personnes and Lieux (017); deleted ones are left out here. */
  people?: { list(): Promise<NamedEntity[]> };
  places?: { list(): Promise<NamedEntity[]> };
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

/** People and places: names only, the exact name first, then French order (FR-022). */
async function namedCandidates(
  kind: "person" | "place",
  store: { list(): Promise<NamedEntity[]> } | undefined,
  query: string,
): Promise<LinkCandidate[]> {
  if (store === undefined) return [];
  const live = (await store.list()).filter((row) => row.deletedAt === null);
  return rankByName(live, query).map((row) => ({
    ref: { kind, id: row.id },
    summary: entitySummary(row),
  }));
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
      const unique = [...new Set(kinds)];
      const all = (
        await Promise.all(
          unique.filter((kind) => kind !== "person" && kind !== "place").map(candidates),
        )
      ).flat();
      const dated = all
        .filter(
          (entry) =>
            needle === "" || entry.haystack.some((field) => normalizeText(field).includes(needle)),
        )
        .sort(compareNewest)
        .map(({ ref, summary }) => ({ ref, summary }));
      // 017: people and places come after the dated library, ranked by name.
      const named = [
        ...(unique.includes("person") ? await namedCandidates("person", deps.people, query) : []),
        ...(unique.includes("place") ? await namedCandidates("place", deps.places, query) : []),
      ];
      return [...dated, ...named].slice(0, limit);
    },
  };
}
