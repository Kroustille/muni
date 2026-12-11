import type { FitnessWorkoutUseCases } from "../application/fitness/workout";
import { lastProgressOn } from "../application/code-projects/derived";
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

export type ClientLinksBundle = {
  linkView: LinkView;
  linkSearch: LinkSearch;
  /** null when no writer is wired: the UI then hides « Relier à… ». */
  souvenirLinkActions: SouvenirLinkActions | null;
  /** Writes of the links a project owns (020); null without code projects. */
  projectLinkActions: ProjectLinkActions | null;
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
}): ClientLinksBundle {
  const code = deps.codeProjects;
  const lastDayOf = async (projectId: string) =>
    code ? lastProgressOn(await code.progress.listProgress(projectId)) : null;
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
    },
    watch: [
      (listener) => deps.items.subscribe(listener),
      ...(code ? [(listener: () => void) => code.progress.subscribe(listener)] : []),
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
              const [projects, progress] = await Promise.all([
                code.projects.listProjects(),
                code.progress.listProgress(),
              ]);
              return projects.map((project) => ({
                project,
                lastProgressOn: lastProgressOn(
                  progress.filter((row) => row.projectId === project.id),
                ),
              }));
            },
          },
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
  };
}
