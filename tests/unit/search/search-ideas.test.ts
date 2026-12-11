import { beforeEach, describe, expect, it } from "vitest";

import { createIdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases } from "@/application/items";
import { createSearchUseCase, searchMatchLine } from "@/application/search";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import { t } from "@/i18n";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

/** 021 FR-025 (T2128): the global search finds an idea by any word of its text. */

function setup() {
  const repository = new InMemoryItemRepository();
  let counter = 0;
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000021-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => Date.parse("2026-12-10T09:00:00.000Z"),
  });
  return {
    repository,
    ideas: createIdeaUseCases({ items }),
    items,
    search: createSearchUseCase({ repository }),
  };
}

let ctx: ReturnType<typeof setup>;

beforeEach(async () => {
  ctx = setup();
  await ctx.repository.meta.set("deviceId", "device-a");
});

const TEXT =
  "Week-end en montagne\nprévoir le train de nuit\nréserver le refuge\nRandonnée au Pic du Midi";

describe("global search over ideas", () => {
  it("finds an idea by a word on its fourth line, accents and case ignored", async () => {
    const idea = await ctx.ideas.createIdea({ text: TEXT });
    await ctx.items.createItem("book", "Midi pile");
    const found = await ctx.search.search("randonnee au pic");
    expect(found.map((item) => item.id)).toEqual([idea.id]);
    expect((await ctx.search.search("MIDI")).map((item) => item.type).sort()).toEqual([
      "book",
      "idea",
    ]);
  });

  it("shows the display title, the label « Idée » and the matching line as meta", async () => {
    const idea = await ctx.ideas.createIdea({ text: TEXT });
    const [found] = await ctx.search.search("pic du midi");
    expect(ideaDisplayTitle(found!)).toBe("Week-end en montagne");
    expect(t("type.idea")).toBe("Idée");
    expect(searchMatchLine(found!, "pic du midi")).toBe("Randonnée au Pic du Midi");
    expect(searchMatchLine(idea, "  REFUGE ")).toBe("réserver le refuge");
  });

  it("adds no meta when the title shows the match, or for other types", async () => {
    const idea = await ctx.ideas.createIdea({ text: TEXT });
    const book = await ctx.items.createItem("book", "Refuge", { author: "Refuge" });
    expect(searchMatchLine(idea, "montagne")).toBeNull();
    expect(searchMatchLine(idea, "  ")).toBeNull();
    expect(searchMatchLine(book, "refuge")).toBeNull();
  });

  it("follows an edit of the text", async () => {
    const idea = await ctx.ideas.createIdea({ text: TEXT });
    await ctx.ideas.updateIdeaText(idea.id, "Week-end en montagne\nescalade à Céüse");
    expect(await ctx.search.search("pic du midi")).toEqual([]);
    expect((await ctx.search.search("ceuse")).map((item) => item.id)).toEqual([idea.id]);
  });
});
