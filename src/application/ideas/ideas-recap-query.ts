import type { RecapDateRange, RecapDeps } from "@/application/recap/contributor-types";
import { fieldStampToLocalDateKey, toLocalDateKey } from "@/application/shared/activity-days";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import { summarizeIdeas, type IdeaRecapEntry, type IdeasRecap } from "@/domain/ideas/ideas-recap";
import { isFreeIdea } from "@/domain/ideas/project-ideas";
import type { Item } from "@/domain/item";

/**
 * 021 US5: the récap's ideas from the item store, on the récap's calendar days. A réalisée idea
 * counts on the day of its state stamp (FR-049); deleted ideas count nowhere.
 */
export function ideaRecapEntry(item: Item, timeZone: string): IdeaRecapEntry | null {
  const notedOn = toLocalDateKey(item.createdAt, timeZone);
  if (notedOn === null) return null;
  const stamp = item.fieldsUpdatedAt.status;
  const realizedOn =
    item.status === "realized"
      ? ((stamp !== undefined ? fieldStampToLocalDateKey(stamp, timeZone) : null) ?? notedOn)
      : null;
  return {
    id: item.id,
    title: ideaDisplayTitle(item),
    notedOn,
    realizedOn,
    deleted: item.deletedAt !== null,
  };
}

/**
 * 024 FR-021: only free ideas count here; a live project's ideas (archived ones' included)
 * count in the « Code » line instead.
 */
export async function collectIdeasRecap(
  deps: Pick<RecapDeps, "items" | "codeProjects">,
  range: RecapDateRange,
): Promise<IdeasRecap | null> {
  const [ideas, liveProjects] = await Promise.all([
    deps.items.query({ type: "idea" }),
    deps.codeProjects?.liveProjectIds?.() ?? Promise.resolve(new Set<string>()),
  ]);
  const entries = ideas
    .filter((item) => isFreeIdea(item, liveProjects))
    .map((item) => ideaRecapEntry(item, range.timeZone))
    .filter((entry): entry is IdeaRecapEntry => entry !== null);
  return summarizeIdeas(entries, range);
}
