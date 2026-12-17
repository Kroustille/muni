import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

import { itemToWire, newItem, type Item } from "../../src/domain/item";

/**
 * 024 e2e seeding: ideas pushed through `/api/sync/push`, as another device would (tasks.md E2E
 * rules: a `page.reload()` then pulls them onto the device). Every field carries a fresh stamp,
 * so a later push of the same idea (another device reordering it) wins the merge.
 */

export type SeedIdea = {
  /** Reuse an id to push a newer state of the same idea. */
  id?: string;
  /** The text: its first line is the title (021). */
  text: string;
  projectId?: string | null;
  projectRank?: string | null;
  status?: "open" | "realized" | "archived";
  /** `YYYY-MM-DD`, for a realized project idea. */
  realizedOn?: string | null;
  createdAt?: string;
};

let counter = 0;

/** A fresh HLC stamp from a device of its own (later than every earlier call). */
function freshStamp(): string {
  counter += 1;
  return `${Date.now()}-${counter}-e2e00000-0000-4000-8000-000000000024`;
}

export function buildIdea(seed: SeedIdea): Item {
  const stamp = freshStamp();
  const item = newItem({
    id: seed.id ?? randomUUID(),
    type: "idea",
    title: seed.text.split("\n")[0]!,
    notes: seed.text,
    status: seed.status ?? "open",
    createdAt: seed.createdAt ?? new Date(Date.now() - 86_400_000).toISOString(),
    projectId: seed.projectId ?? null,
    projectRank: seed.projectRank ?? null,
    realizedOn: seed.realizedOn ?? null,
  });
  return {
    ...item,
    fieldsUpdatedAt: {
      title: stamp,
      notes: stamp,
      status: stamp,
      projectId: stamp,
      projectRank: stamp,
      realizedOn: stamp,
    },
  };
}

/** Pushes the ideas to the account; returns them (with their ids). */
export async function pushIdeas(page: Page, seeds: readonly SeedIdea[]): Promise<Item[]> {
  const ideas = seeds.map(buildIdea);
  const response = await page.request.post("/api/sync/push", {
    headers: { origin: new URL(page.url()).origin },
    data: { items: ideas.map((idea) => itemToWire(idea)) },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return ideas;
}
