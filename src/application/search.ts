import { ideaDisplayTitle } from "../domain/ideas/idea-text";
import type { Item } from "../domain/item";
import { normalizeText } from "../domain/text";
import type { ItemRepository } from "./ports/item-repository";
import type { CookbookUseCases } from "./cookbooks/cookbook-use-cases";

export type SearchUseCaseDeps = {
  repository: ItemRepository;
  cookbooks?: Pick<CookbookUseCases, "getCookbook" | "subscribe">;
};

export type SearchUseCase = {
  search(query: string): Promise<Item[]>;
};

type IndexedItem = {
  item: Item;
  normalizedFields: string[];
};

async function indexedFieldsForItem(
  item: Item,
  getCookbook: CookbookUseCases["getCookbook"] | undefined,
): Promise<string[]> {
  const fields = [normalizeText(item.title)];
  if (item.type === "book" && item.author) {
    fields.push(normalizeText(item.author));
  }
  if (item.type === "movie" && item.director) {
    fields.push(normalizeText(item.director));
  }
  // 021 FR-025: an idea matches by any word of its text.
  if (item.type === "idea" && item.notes) {
    fields.push(normalizeText(item.notes));
  }
  if (item.type === "recipe" && item.cookbookId && getCookbook) {
    const cookbook = await getCookbook(item.cookbookId);
    if (cookbook) {
      fields.push(normalizeText(cookbook.title));
      if (cookbook.author) fields.push(normalizeText(cookbook.author));
    }
  }
  return fields;
}

/**
 * The line of an idea's text that holds the query, shown as the result's meta when the display
 * title does not show the match (021 FR-025); null otherwise, and for every other type.
 */
export function searchMatchLine(item: Item, query: string): string | null {
  if (item.type !== "idea" || !item.notes) return null;
  const needle = normalizeText(query.trim());
  if (needle === "" || normalizeText(ideaDisplayTitle(item)).includes(needle)) return null;
  const line = item.notes
    .split("\n")
    .find((candidate) => normalizeText(candidate).includes(needle));
  return line?.trim() || null;
}

/**
 * 024 FR-023: the name of the project an idea belongs to, shown with the result (« Idée · Muni »);
 * null for a free idea, an idea whose project is deleted or unknown here, and every other type.
 */
export function searchIdeaProjectName(
  item: Item,
  projects: readonly { id: string; name: string; deletedAt: string | null }[],
): string | null {
  const projectId = item.type === "idea" ? (item.projectId ?? null) : null;
  if (projectId === null) return null;
  const project = projects.find((candidate) => candidate.id === projectId);
  return project === undefined || project.deletedAt !== null ? null : project.name;
}

export function createSearchUseCase({ repository, cookbooks }: SearchUseCaseDeps): SearchUseCase {
  let entries: IndexedItem[] = [];
  let loadPromise: Promise<void> = Promise.resolve();

  const rebuild = async (): Promise<void> => {
    const items = await repository.query();
    entries = await Promise.all(
      items.map(async (item) => ({
        item,
        normalizedFields: await indexedFieldsForItem(item, cookbooks?.getCookbook),
      })),
    );
  };

  const scheduleRebuild = (): void => {
    loadPromise = loadPromise.then(rebuild);
  };

  loadPromise = rebuild();
  repository.subscribe(scheduleRebuild);
  cookbooks?.subscribe(scheduleRebuild);

  return {
    async search(query: string): Promise<Item[]> {
      await loadPromise;
      const normalizedQuery = normalizeText(query);
      if (normalizedQuery.length === 0) return [];
      return entries
        .filter((entry) => entry.normalizedFields.some((field) => field.includes(normalizedQuery)))
        .map((entry) => entry.item);
    },
  };
}
