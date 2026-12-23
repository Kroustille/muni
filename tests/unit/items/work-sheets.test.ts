import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import { loanEdit, loanReturnEdit, recommenderEdit } from "@/application/direct-edit/work-edits";
import {
  createItemPicks,
  LOAN_FIELDS,
  loanMessage,
  loanSince,
  RECOMMENDER_FIELDS,
  recommenderMessage,
  setPerson,
} from "@/components/items/item-picks";
import { LoanDetails } from "@/components/items/loan-sheet";
import type { Item } from "@/domain/item";

import { editWorld, TODAY } from "../direct-edit/fixtures";

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => ({}),
  getPeoplePlacesUseCases: async () => ({}),
  getUnfinishedTexts: () => ({}),
}));

/** 028 T2852: « Conseillé par » and « Prêté à », over the real edits, people and items. */

const YESTERDAY = "2026-12-21";

let world: ReturnType<typeof editWorld>;
let book: Item;
let lea: string;
const show = vi.fn<(undo: UndoPlan, message: string) => void>();

const read = async (): Promise<Item> => (await world.items.getItem(book.id))!;
const loan = async () => {
  const { loanedToPersonId, loanedTo, loanedAt } = await read();
  return [loanedToPersonId, loanedTo, loanedAt];
};
const apply = async (edit: FieldEdit) => (await world.edits.apply(edit))?.undo ?? null;
const loanPicks = () => createItemPicks({ apply, show, fields: LOAN_FIELDS, say: loanMessage });
const recommenderPicks = () =>
  createItemPicks({ apply, show, fields: RECOMMENDER_FIELDS, say: recommenderMessage });
/** « Annuler » on the toast. */
const undoShown = () => world.edits.undo(show.mock.lastCall![0]);

beforeEach(async () => {
  show.mockReset();
  world = editWorld();
  book = await world.items.createItem("book", "Dune");
  lea = (await world.people.findOrCreate("Léa")).id;
});

describe("« Prêté à »", () => {
  it("lends from today at the first tap, and undoes it", async () => {
    const picks = loanPicks();
    await picks.pick(loanEdit(book.id, lea, loanSince(await read(), TODAY)));
    expect(await loan()).toEqual([lea, null, TODAY]);
    expect(show).not.toHaveBeenCalled();

    await picks.closed();
    expect(show).toHaveBeenCalledExactlyOnceWith(expect.anything(), "Prêt ajouté");
    await undoShown();
    expect(await loan()).toEqual([null, null, null]);
  });

  it("undoes a name, a day and the person created, all at once", async () => {
    const picks = loanPicks();
    const zoe = (await world.people.findOrCreate("Zoé")).id;
    await picks.pick(loanEdit(book.id, zoe, TODAY), zoe);
    await picks.pick(loanEdit(book.id, zoe, YESTERDAY));
    await picks.closed();
    expect(await loan()).toEqual([zoe, null, YESTERDAY]);
    expect(show).toHaveBeenCalledOnce();

    await undoShown();
    expect(await loan()).toEqual([null, null, null]);
    expect((await world.people.list()).map(({ name }) => name)).toEqual(["Léa"]);
  });

  it("gives the exact loan back after « Marquer comme rendu »", async () => {
    await world.items.updateItem(book.id, { loanedToPersonId: lea, loanedAt: "2026-11-08" });
    const picks = loanPicks();
    await picks.pick(loanReturnEdit(book.id));
    await picks.closed();
    expect(await loan()).toEqual([null, null, null]);
    expect(show).toHaveBeenLastCalledWith(expect.anything(), "Livre rendu");
    await undoShown();
    expect(await loan()).toEqual([lea, null, "2026-11-08"]);
  });

  it("waits for a day given while the sheet closes", async () => {
    await world.items.updateItem(book.id, { loanedToPersonId: lea, loanedAt: TODAY });
    const picks = loanPicks();
    const closed = picks.closed();
    void picks.pick(loanEdit(book.id, lea, YESTERDAY));
    await closed;
    expect(show).toHaveBeenCalledExactlyOnceWith(expect.anything(), "Prêt modifié");
    await undoShown();
    expect(await loan()).toEqual([lea, null, TODAY]);
  });

  it("says nothing when nothing was chosen, or when it ends as it started", async () => {
    const picks = loanPicks();
    await picks.closed();
    await picks.pick(loanEdit(book.id, lea, TODAY));
    await picks.pick(loanReturnEdit(book.id));
    await picks.closed();
    expect(show).not.toHaveBeenCalled();
  });

  it("starts again at the next opening", async () => {
    const picks = loanPicks();
    await picks.pick(loanEdit(book.id, lea, TODAY));
    await picks.closed();
    await picks.pick(loanEdit(book.id, lea, YESTERDAY));
    await picks.closed();
    await undoShown();
    expect(await loan()).toEqual([lea, null, TODAY]);
  });

  it("keeps the choices already saved when one fails", async () => {
    const picks = loanPicks();
    await picks.pick(loanEdit(book.id, lea, TODAY));
    await expect(picks.pick(loanEdit("missing", lea, TODAY))).rejects.toThrow();
    await picks.closed();
    await undoShown();
    expect(await loan()).toEqual([null, null, null]);
  });

  it("keeps the day when only the person changes", async () => {
    const tom = (await world.people.findOrCreate("Tom")).id;
    await world.items.updateItem(book.id, { loanedToPersonId: lea, loanedAt: "2026-11-08" });
    const picks = loanPicks();
    await picks.pick(loanEdit(book.id, tom, loanSince(await read(), TODAY)));
    await picks.closed();
    expect(await loan()).toEqual([tom, null, "2026-11-08"]);
    await undoShown();
    expect(await loan()).toEqual([lea, null, "2026-11-08"]);
  });
});

describe("« Conseillé par »", () => {
  it("sets, changes and removes one person, each undone", async () => {
    const recommender = async () => (await read()).recommendedByPersonId;
    const tom = (await world.people.findOrCreate("Tom")).id;
    const picks = recommenderPicks();
    for (const [person, message, before] of [
      [lea, "Recommandation ajoutée", null],
      [tom, "Recommandation modifiée", lea],
      [null, "Recommandation retirée", tom],
    ] as const) {
      await picks.pick(recommenderEdit(book.id, person));
      await picks.closed();
      expect(show).toHaveBeenLastCalledWith(expect.anything(), message);
      await undoShown();
      expect(await recommender()).toBe(before);
      await world.edits.apply(recommenderEdit(book.id, person));
    }
  });

  it("is someone to take away even by the name from before people", () => {
    expect(setPerson(null, "Paul")).toBe("");
    expect(setPerson(null, " ")).toBeNull();
    expect(setPerson(null, null)).toBeNull();
    expect(setPerson("lea", "Léa")).toBe("lea");
  });
});

describe("LoanDetails", () => {
  const html = (props: Partial<Parameters<typeof LoanDetails>[0]>) =>
    renderToStaticMarkup(
      createElement(LoanDetails, {
        name: null,
        since: "2026-11-08",
        today: TODAY,
        failed: false,
        onDate() {},
        onReturn() {},
        ...props,
      }),
    );

  it("offers the day and the return", () => {
    expect(html({})).toContain("Depuis le");
    expect(html({})).toContain('aria-label="Modifier la date du prêt : 8 nov."');
    expect(html({})).toContain("Marquer comme rendu");
    expect(html({})).not.toContain('role="alert"');
    expect(html({ failed: true })).toContain('role="alert"');
  });

  it("asks for a day when the loan has none, and for no day without a person", () => {
    expect(html({ since: null })).toContain("Choisir un jour");
    const legacy = html({ name: "Paul", onDate: undefined });
    expect(legacy).toContain("Paul");
    expect(legacy).not.toContain("Depuis le");
    expect(legacy).toContain("Marquer comme rendu");
  });
});
