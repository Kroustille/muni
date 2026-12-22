import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { LinkCandidate } from "@/application/links/link-search";
import { changeSouvenirLinks } from "@/application/links/souvenir-link-actions";
import { createLivePicks } from "@/components/links/live-picks";
import { LinkPicker, type LinkPickerProps } from "@/components/links/link-picker";

vi.mock("@/composition/client", () => ({
  getClientLinks: async () => ({}),
  getPeoplePlacesUseCases: async () => ({}),
}));

/** 028 T2823: the picker of a page, which saves each pick at once. */

const candidate = (id: string): LinkCandidate => ({
  ref: { kind: "person", id },
  summary: { title: id, date: null, excerpt: null, itemType: null },
});
const [lea, tom, zoe] = ["Léa", "Tom", "Zoé"].map(candidate) as [
  LinkCandidate,
  LinkCandidate,
  LinkCandidate,
];
const names = (selection: readonly LinkCandidate[]) => selection.map(({ ref }) => ref.id);

function sheet(initial: LinkCandidate[] = [lea]) {
  const given: { names: string[]; created: string | null }[] = [];
  const calls = { closed: 0, failed: 0, shown: names(initial) };
  let fail = false;
  let hold: Promise<void> | null = null;
  const picks = createLivePicks({
    initial,
    async onPick(selection, created) {
      if (hold !== null) await hold;
      if (fail) throw new Error("full");
      given.push({ names: names(selection), created: created?.ref.id ?? null });
    },
    onClosed: () => (calls.closed += 1),
    onSettled(saved, failed) {
      calls.shown = names(saved);
      if (failed) calls.failed += 1;
    },
  });
  return {
    picks,
    given,
    calls,
    failNext: (value: boolean) => (fail = value),
    holdUntil: (promise: Promise<void>) => (hold = promise),
  };
}

describe("live picks", () => {
  it("gives the whole selection at each pick, in order", async () => {
    const { picks, given } = sheet();
    void picks.add(tom);
    void picks.remove(lea);
    await picks.add(zoe);
    expect(given.map((pick) => pick.names)).toEqual([["Léa", "Tom"], ["Tom"], ["Tom", "Zoé"]]);
  });

  it("says who was created by the pick, not who was only found", async () => {
    const { picks, given } = sheet([]);
    await picks.create(async () => ({ candidate: tom, isNew: true }));
    await picks.create(async () => ({ candidate: zoe, isNew: false }));
    expect(given.map((pick) => pick.created)).toEqual(["Tom", null]);
  });

  it("writes nothing for someone already there", async () => {
    const { picks, given } = sheet();
    await picks.add(lea);
    await picks.remove(tom);
    expect(given).toEqual([]);
  });

  it("shows again what is stored when a pick can't be saved, and goes on from there", async () => {
    const { picks, given, calls, failNext } = sheet();
    failNext(true);
    await picks.add(tom);
    expect(calls).toMatchObject({ failed: 1, shown: ["Léa"] });
    await picks.create(() => Promise.reject(new Error("no name")));
    expect(calls.failed).toBe(2);
    failNext(false);
    await picks.add(zoe);
    expect(given.map((pick) => pick.names)).toEqual([["Léa", "Zoé"]]);
    expect(calls.shown).toEqual(["Léa", "Zoé"]);
  });

  it("tells it is closed once, after the last pick is saved", async () => {
    const { picks, given, calls, holdUntil } = sheet();
    let release!: () => void;
    holdUntil(new Promise((resolve) => (release = resolve)));
    void picks.add(tom);
    const closed = picks.close();
    void picks.close();
    await Promise.resolve();
    expect(calls.closed).toBe(0);
    release();
    await closed;
    expect(given).toHaveLength(1);
    expect(calls.closed).toBe(1);
  });
});

describe("the picker's sheet", () => {
  const render = (props: Partial<LinkPickerProps>) =>
    renderToStaticMarkup(
      createElement(LinkPicker, {
        open: true,
        onClose() {},
        kinds: ["person"],
        initialSelection: [lea],
        ...props,
      } as LinkPickerProps) as ReactElement,
    );
  const live = { onPick: async () => undefined, onClosed() {} };

  it("has no « Terminé » and no roles when it is live", () => {
    const html = render({ live, roleChoices: ["linked", "recommended_by"] });
    expect(html).toContain('data-testid="link-picker-selected"');
    expect(html).not.toContain("link-picker-done");
    expect(html).not.toContain("link-role-");
  });

  it("keeps them otherwise; it is named after its field when asked", () => {
    expect(render({ live, title: "Avec" })).toMatch(/<h2[^>]*>Avec<\/h2>/u);
    const html = render({ onDone() {}, roleChoices: ["linked", "recommended_by"] });
    expect(html).toMatch(/<h2[^>]*>Relier à…<\/h2>/u);
    expect(html).toContain("Terminé");
    expect(html).toContain("link-role-recommended_by");
  });
});

describe("changeSouvenirLinks", () => {
  const link = (kind: "person" | "place" | "item", id: string) => ({ kind, id });

  it("applies what the sheet changed to the links as they are now", () => {
    const change = changeSouvenirLinks(
      [link("person", "lea"), link("person", "tom")],
      [link("person", "lea"), link("person", "zoe")],
    );
    // Meanwhile a sync brought a place, and took Léa away.
    expect(change([link("person", "tom"), link("place", "lac")])).toEqual([
      link("place", "lac"),
      link("person", "zoe"),
    ]);
    expect(change([link("person", "zoe")])).toEqual([link("person", "zoe")]);
  });
});
