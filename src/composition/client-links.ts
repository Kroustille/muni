import type { FitnessWorkoutUseCases } from "../application/fitness/workout";
import { createLinkSearch, type LinkSearch } from "../application/links/link-search";
import {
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
  /** null until the 015 souvenir use cases are adapted to this port: the UI then hides the actions. */
  souvenirLinkActions: SouvenirLinkActions | null;
};

/** Liés (016 US6): read side over the 015 souvenir store, the item store, plants and workouts. */
export function wireClientLinks(deps: {
  souvenirs: SouvenirStore;
  items: ItemRepository;
  plants: PlantUseCases;
  workouts: FitnessWorkoutUseCases;
  souvenirLinkActions?: SouvenirLinkActions | null;
}): ClientLinksBundle {
  const linkView = createLinkView({
    sources: [souvenirEdgeSource(deps.souvenirs)],
    resolvers: {
      souvenir: resolverFrom((id) => deps.souvenirs.get(id), souvenirSummary),
      item: resolverFrom((id) => deps.items.get(id), itemSummary),
      plant: resolverFrom((id) => deps.plants.getPlant(id), plantSummary),
      fitness_workout: resolverFrom((id) => deps.workouts.getWorkout(id), workoutSummary),
    },
    watch: [(listener) => deps.items.subscribe(listener)],
  });
  const linkSearch = createLinkSearch({
    souvenirs: deps.souvenirs,
    items: deps.items,
    plants: { list: () => deps.plants.listPlants() },
    workouts: { list: () => deps.workouts.listWorkouts() },
  });
  return { linkView, linkSearch, souvenirLinkActions: deps.souvenirLinkActions ?? null };
}
