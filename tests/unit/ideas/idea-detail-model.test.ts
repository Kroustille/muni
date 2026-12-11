import { describe, expect, it } from "vitest";

import {
  ideaActions,
  ideaEditCheck,
  ideaPageDates,
  ideaState,
} from "@/components/items/idea-detail-model";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import { ITEM_TEXT_MAX_LENGTH, type Item } from "@/domain/item";
import { t } from "@/i18n";

import { buildIdea, instantDaysBefore, TODAY } from "./fixtures";

/** 021 US2 (T2130): what the idea page shows and offers. */

const PARIS = "Europe/Paris";

function idea(status: Item["status"], notedDaysAgo: number, stateDaysAgo?: number): Item {
  const built = buildIdea({
    notes: "Repeindre le banc\nen bleu",
    status,
    createdAt: instantDaysBefore(notedDaysAgo),
  });
  const stamp = `${Date.parse(instantDaysBefore(stateDaysAgo ?? notedDaysAgo))}-0-dev1`;
  return { ...built, fieldsUpdatedAt: { ...built.fieldsUpdatedAt, status: stamp } };
}

describe("ideaDisplayTitle", () => {
  it("derives the title from the text, and falls back on the stored title", () => {
    const built = buildIdea({ notes: "  Première ligne  \nsuite" });
    expect(ideaDisplayTitle({ ...built, title: "Ancien titre" })).toBe("Première ligne");
    expect(ideaDisplayTitle({ ...built, notes: null, title: "Titre seul" })).toBe("Titre seul");
    expect(ideaDisplayTitle({ ...built, notes: "   ", title: "Titre seul" })).toBe("Titre seul");
  });
});

describe("page dates (FR-016)", () => {
  it("says when an open idea was noted", () => {
    expect(ideaPageDates(idea("open", 1), PARIS, TODAY)).toEqual(["Notée hier"]);
    expect(ideaPageDates(idea(null, 0), PARIS, TODAY)).toEqual(["Notée aujourd'hui"]);
  });

  it("adds the day the idea was realised or archived, from its state stamp", () => {
    expect(ideaPageDates(idea("realized", 40, 0), PARIS, TODAY)).toEqual([
      "Notée le 31 oct.",
      "Réalisée aujourd'hui",
    ]);
    expect(ideaPageDates(idea("archived", 10, 3), PARIS, TODAY)).toEqual([
      "Notée le 30 nov.",
      "Archivée il y a 3 jours",
    ]);
  });
});

describe("actions per state (FR-017)", () => {
  it("offers Réalisée then Archiver on an open idea", () => {
    expect(ideaState(idea(null, 0))).toBe("open");
    expect(ideaActions("open")).toEqual([
      { to: "realized", variant: "secondary", testId: "idea-realize", label: "Réalisée" },
      { to: "archived", variant: "quiet", testId: "idea-archive", label: "Archiver" },
    ]);
    expect(ideaActions(null)).toEqual(ideaActions("open"));
  });

  it("offers Rouvrir then the other end state on a closed idea", () => {
    expect(ideaActions("realized")).toEqual([
      { to: "open", variant: "secondary", testId: "idea-reopen", label: "Rouvrir" },
      { to: "archived", variant: "quiet", testId: "idea-archive", label: "Archiver" },
    ]);
    expect(ideaActions("archived")).toEqual([
      { to: "open", variant: "secondary", testId: "idea-reopen", label: "Rouvrir" },
      { to: "realized", variant: "quiet", testId: "idea-realize", label: "Réalisée" },
    ]);
  });
});

describe("edit mode (FR-027)", () => {
  it("can save a text with a non-blank character, up to 50 000 characters", () => {
    expect(ideaEditCheck("Une idée")).toEqual({ canSave: true, message: null });
    expect(ideaEditCheck("a".repeat(ITEM_TEXT_MAX_LENGTH))).toEqual({
      canSave: true,
      message: null,
    });
  });

  it("disables « Enregistrer » for an empty text, with a calm hint", () => {
    expect(ideaEditCheck(" \n ")).toEqual({ canSave: false, message: t("ideas.edit.empty") });
    expect(t("ideas.edit.empty")).toBe("Écris quelque chose, ou supprime l'idée.");
  });

  it("disables « Enregistrer » above 50 000 characters", () => {
    expect(ideaEditCheck("a".repeat(ITEM_TEXT_MAX_LENGTH + 1))).toEqual({
      canSave: false,
      message: t("ideas.text.tooLong"),
    });
  });
});
