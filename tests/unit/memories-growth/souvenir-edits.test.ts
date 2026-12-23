import { describe, expect, it, vi } from "vitest";

import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import type { LinkCandidate } from "@/application/links/link-search";
import { changeSouvenirLinks } from "@/application/links/souvenir-link-actions";
import { createLinkPicks, souvenirEdit } from "@/components/memories/souvenir-edits";
import { entityMessage } from "@/components/memories/souvenir-entity-row";
import { MAX_LINKS, type SouvenirLink } from "@/domain/memories-growth-shared";
import type { Souvenir } from "@/domain/souvenir";
import { t } from "@/i18n";

const person = (id: string): SouvenirLink => ({ kind: "person", id });
const place = (id: string): SouvenirLink => ({ kind: "place", id });
const candidate = (kind: "person" | "place", id: string): LinkCandidate => ({
  ref: { kind, id },
  summary: { title: id, date: null, excerpt: null, itemType: null },
});
const owner = { kind: "souvenir", id: "s1" } as const;

/** One souvenir in memory, and the picker of its page. */
function setup(links: SouvenirLink[]) {
  let current = links;
  const show = vi.fn<(undo: UndoPlan, message: string) => void>();
  const apply = vi.fn(async (edit: FieldEdit): Promise<UndoPlan | null> => {
    const before = current;
    const change = edit.change as (souvenir: Souvenir) => { links: SouvenirLink[] };
    // As the use case does: the change may run twice.
    change({ links: current } as Souvenir);
    current = change({ links: current } as Souvenir).links;
    return [{ kind: "fields", owner, values: { links: before } }];
  });
  const say = (before: readonly SouvenirLink[], after: readonly SouvenirLink[]) =>
    entityMessage("with", before, after);
  const picks = createLinkPicks({
    edit: (change) => souvenirEdit("s1", (current) => ({ links: change(current.links) })),
    apply,
    show,
    say,
  });
  return { picks, show, links: () => current };
}

describe("the picker of a souvenir's page (028 FR-015)", () => {
  it("undoes the whole sheet at once, whoever it created included", async () => {
    const { picks, show, links } = setup([place("lac")]);
    await picks.pick(changeSouvenirLinks([], [person("lea")]));
    await picks.pick(
      changeSouvenirLinks([person("lea")], [person("lea"), person("tom")]),
      candidate("person", "tom"),
    );
    expect(show).not.toHaveBeenCalled();
    picks.closed();

    expect(links()).toEqual([place("lac"), person("lea"), person("tom")]);
    expect(show).toHaveBeenCalledExactlyOnceWith(
      [
        { kind: "fields", owner, values: { links: [place("lac")] } },
        { kind: "remove_if_unused", entity: "person", id: "tom" },
      ],
      "Personnes ajoutées",
    );
  });

  it("says nothing when nothing was picked, or when it ends as it started", async () => {
    const { picks, show } = setup([person("lea")]);
    picks.closed();
    await picks.pick(changeSouvenirLinks([person("lea")], [person("lea"), person("tom")]));
    await picks.pick(changeSouvenirLinks([person("lea"), person("tom")], [person("lea")]));
    picks.closed();
    expect(show).not.toHaveBeenCalled();
  });

  it("starts again at the next opening", async () => {
    const { picks, show } = setup([]);
    await picks.pick(changeSouvenirLinks([], [person("lea")]));
    picks.closed();
    await picks.pick(changeSouvenirLinks([person("lea")], []));
    picks.closed();
    expect(show).toHaveBeenLastCalledWith(
      [{ kind: "fields", owner, values: { links: [person("lea")] } }],
      "Personne retirée",
    );
  });

  it("names what the sheet did", () => {
    expect(entityMessage("with", [], [person("a")])).toBe("Personne ajoutée");
    expect(entityMessage("where", [person("a")], [person("a"), place("b")])).toBe("Lieu ajouté");
    expect(entityMessage("with", [person("a")], [person("a"), person("b")])).toBe(
      "Personnes modifiées",
    );
    expect(entityMessage("where", [place("a"), place("b")], [])).toBe("Lieux retirés");
  });
});

it("says the real limit of links", () => {
  expect(t("memories.error.tooManyLinks")).toContain(` ${MAX_LINKS} `);
});
