import { DEFAULT_ACTIVITY_TIMEZONE, toLocalDateKey } from "@/application/shared/activity-days";
import { pickResurfacedIdea, type ResurfaceCandidate } from "@/domain/ideas/resurfacing";
import type { Item } from "@/domain/item";

import type { ItemUseCases } from "../items";
import type { IdeaUseCases } from "./idea-use-cases";

/**
 * 021 US3: « Il y a un mois, tu as noté… » on Aujourd'hui. The pure rule picks the day's idea
 * from the items Aujourd'hui already read (FR-043); this use case supplies the Europe/Paris days,
 * writes the claim, and answers the card. Every write is one field, local and synced.
 */

export type ResurfacedIdea = {
  item: Item;
  /** Calendar days since the idea was noted (for « Il y a … »). */
  ageDays: number;
  /** The idea's noted day and today, `YYYY-MM-DD` (inputs of `formatLongAgoFr`). */
  notedOn: string;
  today: string;
};

export type ResurfaceAnswer = "realize" | "archive" | "later";

export type ResurfacingUseCase = {
  /**
   * Today's idea from every item row (deleted ones included, other types ignored). A new pick is
   * claimed (`resurfacedOn` = today) before it is returned; today's idea is returned as is.
   */
  resurface(items: readonly Item[], today: string): Promise<ResurfacedIdea | null>;
  /** Answers the card with one write; resolves to its undo (one write too). */
  answer(id: string, answer: ResurfaceAnswer, today: string): Promise<() => Promise<void>>;
};

export type ResurfacingDeps = {
  ideas: Pick<
    IdeaUseCases,
    "claimResurfacedIdea" | "setIdeaStatus" | "snoozeIdea" | "unsnoozeIdea"
  >;
  items: Pick<ItemUseCases, "getItem">;
  timeZone?: string;
};

function candidateOf(item: Item, timeZone: string): ResurfaceCandidate | null {
  const notedOn = toLocalDateKey(item.createdAt, timeZone);
  if (notedOn === null) return null;
  const status = item.status;
  return {
    id: item.id,
    createdAt: item.createdAt,
    notedOn,
    status: status === "open" || status === "realized" || status === "archived" ? status : null,
    deletedAt: item.deletedAt,
    resurfacedOn: item.resurfacedOn ?? null,
    snoozedUntil: item.snoozedUntil ?? null,
  };
}

export function createResurfacingUseCase(deps: ResurfacingDeps): ResurfacingUseCase {
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;

  async function requireIdea(id: string): Promise<Item> {
    const item = await deps.items.getItem(id);
    if (item === undefined || item.type !== "idea") throw new Error(`Unknown idea: ${id}`);
    return item;
  }

  return {
    async resurface(items, today) {
      const ideas = items.filter((item) => item.type === "idea");
      const candidates = ideas
        .map((item) => candidateOf(item, timeZone))
        .filter((candidate): candidate is ResurfaceCandidate => candidate !== null);
      const decision = pickResurfacedIdea({ today, ideas: candidates });
      if (decision.kind === "none") return null;
      const picked = ideas.find((item) => item.id === decision.ideaId)!;
      const item = decision.claim ? await deps.ideas.claimResurfacedIdea(picked.id, today) : picked;
      const notedOn = candidates.find((candidate) => candidate.id === picked.id)!.notedOn;
      return { item, ageDays: decision.ageDays, notedOn, today };
    },

    async answer(id, answer, today) {
      const idea = await requireIdea(id);
      if (answer === "later") {
        const previous = idea.snoozedUntil ?? null;
        await deps.ideas.snoozeIdea(id, today);
        return async () => {
          await deps.ideas.unsnoozeIdea(id, previous);
        };
      }
      const previous =
        idea.status === "realized" || idea.status === "archived" ? idea.status : "open";
      await deps.ideas.setIdeaStatus(id, answer === "realize" ? "realized" : "archived");
      return async () => {
        await deps.ideas.setIdeaStatus(id, previous);
      };
    },
  };
}
