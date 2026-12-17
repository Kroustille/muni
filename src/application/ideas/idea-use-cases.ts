import { ideaTextIssue, ideaTitleFromText, normalizeIdeaText } from "@/domain/ideas/idea-text";
import { SNOOZE_DAYS } from "@/domain/ideas/resurfacing";
import type { IdeaStatus, Item } from "@/domain/item";

import type { ItemUseCases } from "../items";

/**
 * 021 use cases for ideas (data-model « Use cases »). Every one is a local item write, queued for
 * the next sync, so all of them work offline. The text and its derived title are always written
 * together under one stamp (FR-014); the state, the claim and the snooze are one field each.
 */

/** A text that cannot be saved: blank once trimmed, or longer than 50 000 characters. */
export class IdeaTextError extends Error {
  constructor(readonly code: "empty" | "too_long") {
    super(`idea text ${code === "empty" ? "is blank" : "is too long"}`);
    this.name = "IdeaTextError";
  }
}

export type IdeaUseCases = {
  /**
   * Saves the raw capture: the text is normalised here, never while the owner types. A project
   * idea (024) is created with its project and its order key in the same write.
   */
  createIdea(input: {
    text: string;
    projectId?: string | null;
    projectRank?: string | null;
  }): Promise<Item>;
  updateIdeaText(id: string, text: string): Promise<Item>;
  setIdeaStatus(id: string, status: IdeaStatus): Promise<Item>;
  /** Aujourd'hui shows this idea today (the resurfacing claim). */
  claimResurfacedIdea(id: string, today: string): Promise<Item>;
  /** « Plus tard »: the idea sleeps for 30 days. */
  snoozeIdea(id: string, today: string): Promise<Item>;
  /** Undo of « Plus tard »: the previous value comes back. */
  unsnoozeIdea(id: string, previous: string | null): Promise<Item>;
};

export type IdeaUseCasesDeps = {
  items: Pick<ItemUseCases, "createItem" | "updateItem" | "getItem">;
};

function checkedText(raw: string): string {
  const issue = ideaTextIssue(raw);
  if (issue !== null) throw new IdeaTextError(issue);
  return normalizeIdeaText(raw);
}

/** The calendar day `days` after `day` (`YYYY-MM-DD`), on UTC day numbers. */
function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

export function createIdeaUseCases({ items }: IdeaUseCasesDeps): IdeaUseCases {
  async function requireIdea(id: string): Promise<Item> {
    const item = await items.getItem(id);
    if (item === undefined || item.type !== "idea") throw new Error(`Unknown idea: ${id}`);
    return item;
  }

  return {
    async createIdea({ text, projectId = null, projectRank = null }) {
      const notes = checkedText(text);
      return items.createItem("idea", ideaTitleFromText(notes), {
        notes,
        status: "open",
        ...(projectId === null ? {} : { projectId, projectRank }),
      });
    },

    async updateIdeaText(id, text) {
      const notes = checkedText(text);
      const idea = await requireIdea(id);
      if (idea.notes === notes) return idea;
      return items.updateItem(
        id,
        { title: ideaTitleFromText(notes), notes },
        { stampTogether: true },
      );
    },

    setIdeaStatus: (id, status) => items.updateItem(id, { status }),

    claimResurfacedIdea: (id, today) => items.updateItem(id, { resurfacedOn: today }),

    snoozeIdea: (id, today) => items.updateItem(id, { snoozedUntil: addDays(today, SNOOZE_DAYS) }),

    unsnoozeIdea: (id, previous) => items.updateItem(id, { snoozedUntil: previous }),
  };
}
