import type { FitnessWorkoutUseCases } from "../application/fitness/workout";
import { lastProgressOn } from "../application/code-projects/derived";
import { ideasOfProject } from "../application/code-projects/project-days";
import {
  createProjectLinkActions,
  type ProjectLinkActions,
} from "../application/code-projects/project-link-actions";
import type { CodeProgressUseCases } from "../application/code-projects/progress-use-cases";
import type { CodeProjectUseCases } from "../application/code-projects/project-use-cases";
import { createLinkSearch, type LinkSearch } from "../application/links/link-search";
import {
  codeProjectEdgeSource,
  codeProjectSummary,
  createLinkView,
  itemSummary,
  plantSummary,
  resolverFrom,
  souvenirEdgeSource,
  souvenirSummary,
  workoutSummary,
  type LinkView,
} from "../application/links/link-view";
import type { SouvenirLinkActions } from "../application/links/souvenir-link-actions";
import type { ItemRepository } from "../application/ports/item-repository";
import type { SouvenirStore } from "../application/ports/memories-growth-repositories";
import type { PlantUseCases } from "../application/plants-garden/plant-use-cases";
import type { AchievementStore } from "../application/ports/memories-growth-repositories";
import type { PeoplePlacesLocalStores } from "../application/ports/people-places-repositories";
import {
  achievementEdgeSource,
  achievementSummary,
  entitySummary,
  itemEdgeSource,
} from "../application/people-places/item-edges";
import type { PeopleLinkActions } from "../application/people-places/link-actions";
import { mergedResolution } from "../application/people-places/resolve-merged";

export type ClientLinksBundle = {
  linkView: LinkView;
  linkSearch: LinkSearch;
  /** null when no writer is wired: the UI then hides « Relier à… ». */
  souvenirLinkActions: SouvenirLinkActions | null;
  /** Writes of the links a project owns (020); null without code projects. */
  projectLinkActions: ProjectLinkActions | null;
  /** People and places links written on their owner (017); null without people. */
  peopleLinkActions: PeopleLinkActions | null;
};

/** Liés (016 US6): read side over the 015 souvenir store, the item store, plants and workouts. */
export function wireClientLinks(deps: {
  souvenirs: SouvenirStore;
  items: ItemRepository;
  plants: PlantUseCases;
  workouts: FitnessWorkoutUseCases;
  souvenirLinkActions?: SouvenirLinkActions | null;
  /** Projets de code (020): project → item links, and backlinks from souvenirs. */
  codeProjects?: { projects: CodeProjectUseCases; progress: CodeProgressUseCases };
  /** Personnes & lieux (017): item and réalisation edges, people and places resolved. */
  peoplePlaces?: {
    stores: PeoplePlacesLocalStores;
    achievements: AchievementStore;
    linkActions: PeopleLinkActions;
  };
}): ClientLinksBundle {
  const code = deps.codeProjects;
  const people = deps.peoplePlaces;
  // Tombstones resolve too: a deleted person still shows « Camille · supprimé » (FR-017).
  const namedResolver =
    (get: (id: string) => Promise<Parameters<typeof entitySummary>[0] | undefined>) =>
    async (id: string) => {
      const row = await get(id);
      return row === undefined ? undefined : entitySummary(row);
    };
  // 024: a project idea realized on a day makes it a day of progress too.
  const projectIdeas = async () =>
    (await deps.items.query({ type: "idea" })).filter((idea) => idea.projectId !== null);
  const lastDayOf = async (projectId: string) => {
    if (!code) return null;
    const [progress, ideas] = await Promise.all([
      code.progress.listProgress(projectId),
      projectIdeas(),
    ]);
    return lastProgressOn(progress, ideasOfProject(ideas, projectId));
  };
  const linkView = createLinkView({
    sources: [
      souvenirEdgeSource(deps.souvenirs),
      ...(code
        ? [
            codeProjectEdgeSource({
              list: () => code.projects.listProjects(),
              subscribe: (listener) => code.projects.subscribe(listener),
            }),
          ]
        : []),
      ...(people
        ? [
            itemEdgeSource({
              list: () => deps.items.query(),
              subscribe: (listener) => deps.items.subscribe(listener),
            }),
            achievementEdgeSource(people.achievements),
          ]
        : []),
    ],
    resolvers: {
      souvenir: resolverFrom((id) => deps.souvenirs.get(id), souvenirSummary),
      item: resolverFrom((id) => deps.items.get(id), itemSummary),
      plant: resolverFrom((id) => deps.plants.getPlant(id), plantSummary),
      fitness_workout: resolverFrom((id) => deps.workouts.getWorkout(id), workoutSummary),
      ...(code
        ? {
            code_project: async (id: string) => {
              const project = await code.projects.getProject(id);
              return project === undefined
                ? undefined
                : codeProjectSummary(project, await lastDayOf(id));
            },
          }
        : {}),
      ...(people
        ? {
            person: namedResolver((id) => people.stores.persons.get(id)),
            place: namedResolver((id) => people.stores.places.get(id)),
            achievement: resolverFrom((id) => people.achievements.get(id), achievementSummary),
          }
        : {}),
    },
    ...(people
      ? {
          // A merged person or place shows its survivor, wherever the link was stored (FR-015).
          canonical: async () => {
            const [persons, places] = await Promise.all([
              people.stores.persons.list(true),
              people.stores.places.list(true),
            ]);
            const person = mergedResolution(persons);
            const place = mergedResolution(places);
            return (ref) =>
              ref.kind === "person"
                ? { kind: "person", id: person(ref.id) }
                : ref.kind === "place"
                  ? { kind: "place", id: place(ref.id) }
                  : ref;
          },
        }
      : {}),
    watch: [
      (listener) => deps.items.subscribe(listener),
      ...(code ? [(listener: () => void) => code.progress.subscribe(listener)] : []),
      ...(people
        ? [
            (listener: () => void) => people.stores.persons.subscribe(listener),
            (listener: () => void) => people.stores.places.subscribe(listener),
          ]
        : []),
    ],
  });
  const linkSearch = createLinkSearch({
    souvenirs: deps.souvenirs,
    items: deps.items,
    plants: { list: () => deps.plants.listPlants() },
    workouts: { list: () => deps.workouts.listWorkouts() },
    ...(code
      ? {
          codeProjects: {
            list: async () => {
              const [projects, progress, ideas] = await Promise.all([
                code.projects.listProjects(),
                code.progress.listProgress(),
                projectIdeas(),
              ]);
              return projects.map((project) => ({
                project,
                lastProgressOn: lastProgressOn(
                  progress.filter((row) => row.projectId === project.id),
                  ideasOfProject(ideas, project.id),
                ),
              }));
            },
          },
        }
      : {}),
    ...(people
      ? {
          people: { list: () => people.stores.persons.list() },
          places: { list: () => people.stores.places.list() },
        }
      : {}),
  });
  return {
    linkView,
    linkSearch,
    souvenirLinkActions: deps.souvenirLinkActions ?? null,
    projectLinkActions: code
      ? createProjectLinkActions({ projects: code.projects, items: deps.items })
      : null,
    peopleLinkActions: people?.linkActions ?? null,
  };
}
