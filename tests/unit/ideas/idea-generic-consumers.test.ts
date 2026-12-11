import { Lightbulb } from "lucide-react";
import { describe, expect, it } from "vitest";

import { createLinkSearch } from "@/application/links/link-search";
import { localMatches } from "@/application/quick-add/quick-add-query";
import { selectInProgress } from "@/application/today/in-progress";
import { LIST_TYPE_VISUAL } from "@/components/list-type-visual";
import { itemMatchText } from "@/components/quick-add/quick-add-labels";
import { newItem } from "@/domain/item";
import fr from "@/i18n/fr.json";

import { buildIdea } from "./fixtures";

/** 021 research R21: what every generic consumer of item types does with ideas. */

const idea = buildIdea({ notes: "Idée de voyage en Bretagne\nprendre le train de nuit" });
const book = newItem({
  id: "00000021-0000-4000-8000-0000000000b1",
  type: "book",
  title: "Idées reçues",
  createdAt: "2026-11-01T10:00:00.000Z",
});

describe("generic consumers of item types (R21)", () => {
  it("never offers an idea in the link search (FR-064)", async () => {
    const search = createLinkSearch({ items: { query: async () => [idea, book] } });
    const titles = (await search.search("idée", ["item"])).map((r) => r.summary.title);
    expect(titles).toEqual(["Idées reçues"]);
    expect(await search.search("bretagne", ["item"])).toEqual([]);
  });

  it("never shows an idea in « En cours »", () => {
    expect(selectInProgress([idea, { ...idea, status: "realized" }])).toEqual([]);
  });

  it("never shows an idea among the quick-add local matches (D7)", () => {
    expect(localMatches("idée", "all", { items: [idea], souvenirs: [] })).toEqual([]);
  });

  it("draws ideas with the Lightbulb icon in plume (R14)", () => {
    expect(LIST_TYPE_VISUAL.idea.icon).toBe(Lightbulb);
    expect(LIST_TYPE_VISUAL.idea.domain).toBe("idea");
    expect(LIST_TYPE_VISUAL.idea.accentColor).toBe("var(--plume)");
  });

  it("labels an idea « Idée »", () => {
    expect(fr["type.idea"]).toBe("Idée");
    expect(itemMatchText(idea).meta).toBe("Idée");
  });
});
