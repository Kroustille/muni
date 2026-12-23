import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createEditHint } from "@/application/direct-edit/edit-hint";
import { EDIT_HINT_STORAGE_KEY } from "@/application/direct-edit/hint-key";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectChoice, tappedChoice } from "@/components/direct-edit/direct-choice";
import { createDayPick, dayChips, readDay } from "@/components/direct-edit/date-sheet-logic";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import { EditHintLine } from "@/components/direct-edit/edit-hint";
import { FieldRead } from "@/components/direct-edit/field-read";
import { SettingsLine, SettingsSection } from "@/components/direct-edit/settings-section";
import { t } from "@/i18n";

const scope = vi.hoisted(() => ({ openField: null as string | null }));

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => ({}),
  getUnfinishedTexts: () => ({}),
  getEditHint: () => ({}),
}));
vi.mock("@/components/direct-edit/direct-edit-scope", () => ({
  useDirectEdit: () => ({
    owner: { kind: "souvenir", id: "s1" },
    openField: scope.openField,
    open() {},
    shut() {},
    save: async () => true,
  }),
}));

/** 028 T2823: the patterns of a page that aren't typed. */

const TODAY = "2026-12-22";
const YESTERDAY = "2026-12-21";

const render = (element: ReactNode) => renderToStaticMarkup(element as ReactElement);
const tags = (html: string, tag: string) =>
  html.match(new RegExp(`<${tag}(?=[\\s>])[^>]*>`, "gu")) ?? [];

beforeEach(() => {
  scope.openField = null;
});

describe("DirectChoice", () => {
  const MOODS = [
    { value: "joyeux", label: "Joyeux" },
    { value: "calme", label: "Calme" },
    { value: "triste", label: "Triste" },
  ] as const;
  const choice = (value: "joyeux" | "calme" | null) =>
    render(
      createElement(
        DirectChoice<"joyeux" | "calme" | "triste">,
        {
          field: "mood",
          name: "l'humeur",
          value,
          options: MOODS,
          clearable: true,
          edit: () => ({ owner: { kind: "souvenir", id: "s1" }, change: () => ({}) }),
          messages: { changed: "Humeur modifiée", removed: "Humeur retirée" },
        } as never,
        createElement("b", {}, "Joyeux"),
      ),
    );

  it("reads as its value, with one button named with the field and the value", () => {
    const html = choice("joyeux");
    expect(html).toContain('data-field="mood" data-pattern="choice"');
    expect(html).toMatch(/data-testid="edit-read"[^>]*><b>Joyeux<\/b>/u);
    expect(tags(html, "button")).toHaveLength(1);
    expect(html).toMatch(
      /aria-label="Modifier l&#x27;humeur : Joyeux"[^>]*>Modifier l&#x27;humeur<\/button>/u,
    );
    expect(html).not.toContain("data-open");
  });

  it("shows nothing while it is empty and closed: its « + » opens it", () => {
    expect(choice(null)).toBe("");
  });

  it("shows every option in place, the current one pressed", () => {
    scope.openField = "mood";
    const html = choice("joyeux");
    expect(html).toContain("data-open");
    expect(html).toMatch(/role="group" aria-label="Humeur"/u);
    const options = tags(html, "button");
    expect(options).toHaveLength(3);
    expect(options.filter((option) => option.includes('aria-pressed="true"'))).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Joyeux<\/button>/u);
    expect(html).not.toContain("edit-open");

    expect(tags(choice(null), "button").join("")).not.toContain('aria-pressed="true"');
  });

  it("changes on a tap; a second tap removes, when it may be empty", () => {
    expect(tappedChoice(null, "calme", true)).toEqual({ next: "calme" });
    expect(tappedChoice("joyeux", "calme", true)).toEqual({ next: "calme" });
    expect(tappedChoice("joyeux", "joyeux", true)).toEqual({ next: null });
    expect(tappedChoice("joyeux", "joyeux", false)).toBeNull();
  });
});

describe("FieldRead", () => {
  it("reads a value whose sheet opens at a tap", () => {
    const html = render(
      createElement(
        FieldRead,
        { field: "date", pattern: "date", name: "la date", onOpen() {} } as never,
        "dimanche 20 décembre",
      ),
    );
    expect(html).toContain('data-field="date" data-pattern="date"');
    expect(html).toMatch(/data-testid="edit-read"[^>]*>dimanche 20 décembre<\/div>/u);
    expect(html).toContain("Modifier la date</button>");
  });
});

describe("DateSheet", () => {
  const RANGE = { today: TODAY, min: "1900-01-01", max: TODAY };

  it("offers the days that make sense for the field, the current one pressed", () => {
    const chips = ["today", "yesterday"] as const;
    expect(dayChips({ ...RANGE, chips, value: YESTERDAY })).toEqual([
      { chip: "today", day: TODAY, selected: false },
      { chip: "yesterday", day: YESTERDAY, selected: true },
    ]);
    expect(dayChips({ ...RANGE, chips: ["today"], value: null })).toHaveLength(1);
    // Lent today: yesterday is before the loan can start.
    expect(dayChips({ ...RANGE, min: TODAY, chips, value: null })).toEqual([
      { chip: "today", day: TODAY, selected: false },
    ]);
  });

  it("shows « Aujourd'hui », « Hier », « Autre jour… » under the field's name, and no « OK »", () => {
    const html = render(
      createElement(DateSheet, {
        open: true,
        onClose() {},
        title: "Date",
        value: "2026-12-01",
        today: TODAY,
        chips: ["today", "yesterday"],
        onPick() {},
      }),
    );
    expect(html).toContain('data-testid="date-sheet"');
    expect(html).toMatch(/<h2[^>]*>Date<\/h2>/u);
    for (const [id, text] of [
      ["today", "Aujourd&#x27;hui"],
      ["yesterday", "Hier"],
      ["other", "Autre jour…"],
    ])
      expect(html).toMatch(new RegExp(`data-testid="date-sheet-${id}"[^>]*>${text}</button>`, "u"));
    // The date is another day: that chip is the pressed one. Its input waits to be asked for.
    expect(html).toMatch(/aria-pressed="true"[^>]*data-testid="date-sheet-other"/u);
    expect(html).not.toContain("date-sheet-input");
  });

  it("offers « Je ne sais plus » only to a field that takes it, pressed when it is the answer", () => {
    const sheet = (unknown?: { selected: boolean; onPick(): void }) =>
      render(
        createElement(DateSheet, {
          open: true,
          onClose() {},
          title: "Terminé quand ?",
          value: null,
          today: TODAY,
          chips: ["today", "yesterday"],
          onPick() {},
          unknown,
        }),
      );
    expect(sheet()).not.toContain("date-sheet-unknown");
    expect(sheet({ selected: true, onPick() {} })).toMatch(
      /aria-pressed="true"[^>]*data-testid="date-sheet-unknown"[^>]*>Je ne sais plus</u,
    );
    expect(sheet({ selected: false, onPick() {} })).not.toContain('aria-pressed="true"');
  });

  it("refuses a day out of the field's range, with a message", () => {
    expect(readDay("2026-12-20", RANGE)).toEqual({ kind: "ok", day: "2026-12-20" });
    expect(readDay("2026-12-23", RANGE)).toEqual({
      kind: "refused",
      message: t("finishDate.future"),
    });
    // A later limit than today (a release): « aujourd'hui ou un jour passé » would be wrong.
    expect(readDay("2028-01-01", { ...RANGE, max: "2027-12-31" })).toEqual({
      kind: "refused",
      message: t("memories.error.invalidDate"),
    });
    expect(readDay("0002-12-20", RANGE)).toMatchObject({ kind: "refused" });
    expect(readDay("", RANGE)).toEqual({ kind: "none" });
  });

  describe("saving", () => {
    const opened = (value: string | null = TODAY) => {
      const picked: string[] = [];
      const pick = createDayPick({ value, range: () => RANGE, onPick: (day) => picked.push(day) });
      return { pick, picked };
    };

    it("saves nothing while a wheel turns, then the day it stopped on, when the input is left", () => {
      const { pick, picked } = opened();
      pick.type("2026-11-22");
      pick.type("2026-11-14");
      expect(picked).toEqual([]);
      expect(pick.finish()).toBe(true);
      expect(picked).toEqual(["2026-11-14"]);
    });

    it("saves once, however many ways out one gesture takes", () => {
      const { pick, picked } = opened();
      pick.type("2026-11-14");
      expect([pick.finish(), pick.finish()]).toEqual([true, false]);
      expect(picked).toEqual(["2026-11-14"]);
    });

    it("saves the chip, not the day typed before it", () => {
      const { pick, picked } = opened();
      pick.type("2026-11-14");
      pick.choose(YESTERDAY);
      pick.finish();
      expect(picked).toEqual([YESTERDAY]);
    });

    it("changes nothing when it is closed without a choice, or on the same day", () => {
      const { pick, picked } = opened();
      expect(pick.finish()).toBe(false);
      const same = opened();
      same.pick.choose(TODAY);
      const back = opened();
      back.pick.type("2026-11-14");
      back.pick.type(TODAY);
      back.pick.finish();
      expect([...picked, ...same.picked, ...back.picked]).toEqual([]);
    });

    it("saves no day once « Je ne sais plus » was chosen", () => {
      const { pick, picked } = opened();
      pick.type("2026-11-14");
      pick.drop();
      expect(pick.finish()).toBe(false);
      expect(picked).toEqual([]);
    });

    it("never saves a refused day", () => {
      const { pick, picked } = opened();
      pick.type("2026-12-23");
      expect(pick.finish()).toBe(false);
      expect(picked).toEqual([]);
    });
  });
});

describe("AddLine", () => {
  const FIELDS = ["notes", "recommendedBy", "tags", "loan", "mood", "pace"].map((field) => ({
    field,
    label: `Le ${field}`,
    name: field === "mood" ? "humeur" : field,
    onOpen() {},
  }));
  const line = (fields: typeof FIELDS, first?: number) =>
    render(createElement(AddLine, { fields, first }));
  const added = (html: string) =>
    [...html.matchAll(/data-add="([^"]+)"/gu)].map(([, name]) => name);

  it("lists the empty fields in order: four, then « Autres… »", () => {
    const html = line(FIELDS);
    expect(added(html)).toEqual(["notes", "recommendedBy", "tags", "loan"]);
    expect(html).toMatch(/data-testid="edit-add-more"[^>]*>Autres…<\/button>/u);
    expect(added(line(FIELDS, 2))).toEqual(["notes", "recommendedBy"]);
  });

  it("has no « Autres… » when they all fit", () => {
    const html = line(FIELDS.slice(0, 4));
    expect(added(html)).toHaveLength(4);
    expect(html).not.toContain("edit-add-more");
  });

  it("is gone when nothing is empty", () => {
    expect(line([])).toBe("");
  });

  it("names a button after its field", () => {
    const html = line(FIELDS.filter(({ field }) => field === "mood"));
    expect(html).toMatch(/aria-label="Ajouter : humeur"/u);
    expect(html).toContain("Le mood</button>");
  });

  it("lets go of the field being added, without another one taking its place", () => {
    scope.openField = "tags";
    expect(added(line(FIELDS))).toEqual(["notes", "recommendedBy", "loan"]);
    expect(line(FIELDS.filter(({ field }) => field === "tags"))).toBe("");
  });
});

describe("the hint", () => {
  const device = (entries = new Map<string, string>()) => ({
    entries,
    open: () =>
      createEditHint(() => ({
        getItem: (key) => entries.get(key) ?? null,
        setItem: (key, value) => void entries.set(key, value),
      })),
  });

  it("speaks of a finger or of a mouse, and offers « Compris »", () => {
    const hint = (mouse: boolean, ended = false) =>
      render(createElement(EditHintLine, { mouse, ended, onOk() {} }));
    expect(hint(false)).toContain("Touche un texte pour le modifier.");
    expect(hint(true)).toContain("Clique sur un texte pour le modifier.");
    expect(hint(false)).toMatch(/data-testid="edit-hint-ok"[^>]*>Compris<\/button>/u);
    // Ended by an edit: nothing moves under the finger that ended it.
    expect(hint(false)).not.toContain("invisible");
    expect(hint(false, true)).toContain("invisible");
  });

  it("shows on three pages, over several visits", () => {
    const { open } = device();
    expect([open().onPage(), open().onPage(), open().onPage(), open().onPage()]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it("goes for good after « Compris » or a first edit, and says it once", () => {
    const { open, entries } = device();
    const hint = open();
    const told = vi.fn();
    const stop = hint.subscribe(told);
    expect(hint.onPage()).toBe(true);
    hint.end();
    hint.end();
    expect(told).toHaveBeenCalledTimes(1);
    expect([hint.onPage(), open().onPage()]).toEqual([false, false]);
    expect([...entries.keys()]).toEqual([EDIT_HINT_STORAGE_KEY]);
    stop();
  });

  it("never shows on a device that can't remember it", () => {
    expect(createEditHint(() => null).onPage()).toBe(false);
    const blocked = createEditHint(() => {
      throw new Error("blocked");
    });
    expect(blocked.onPage()).toBe(false);
    expect(() => blocked.end()).not.toThrow();
  });
});

describe("« Rangement »", () => {
  const line = (field: string, label: string, value: ReactNode) =>
    createElement(SettingsLine, { key: field, field, label } as never, value);
  const section = (...lines: ReactNode[]) =>
    render(createElement(SettingsSection, {} as never, ...lines));

  it("lists the filled lines only, the label then the value", () => {
    const html = section(
      line("mood", "Ambiance", createElement("b", {}, "Intense")),
      line("pace", "Rythme", null),
      false,
    );
    expect(html).toMatch(/data-testid="edit-settings"[^>]*>.*<h2[^>]*>Rangement<\/h2>/u);
    expect(html.match(/data-testid="edit-setting"/gu)).toHaveLength(1);
    expect(html).toMatch(/data-field="mood"><dt[^>]*>Ambiance<\/dt><dd[^>]*><b>Intense<\/b>/u);
  });

  it("is gone when there is none", () => {
    expect(section()).toBe("");
    expect(section(null, false, line("pace", "Rythme", null))).toBe("");
    expect(section(createElement("i", { key: "own" }))).toContain("Rangement");
  });
});
