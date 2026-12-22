import { describe, expect, it } from "vitest";

import fr from "@/i18n/fr.json";

/** 009 / 015 FR-025: no guilt, no comparison, no streak loss in memories & progression copy. */
const DENY_LIST = ["retard", "échec", "raté", "perdu", "série perdue", "classement", "classé"];

/** 019 FR-035: sport copy never pushes through guilt either. */
const FITNESS_DENY_LIST = [...DENY_LIST, "dois", "manqué", "pas assez", "honte"];

const catalog = fr as Record<string, string>;

const keys = Object.keys(fr).filter(
  (key) => key.startsWith("memories.") || key.startsWith("progression."),
);

const fitnessKeys = Object.keys(fr).filter((key) => key.startsWith("fitness."));

/** The denied words `text` contains. */
function toneViolations(text: string, denyList: readonly string[]): string[] {
  const lower = text.toLowerCase();
  return denyList.filter((word) => lower.includes(word));
}

describe("memories & progression copy tone", () => {
  it("defines memories and progression keys", () => {
    expect(keys.length).toBeGreaterThan(0);
  });

  it.each(keys)("%s avoids guilt and comparison words", (key) => {
    expect(toneViolations(catalog[key]!, DENY_LIST), `"${key}"`).toEqual([]);
  });
});

describe("fitness copy tone (019 FR-035)", () => {
  it("defines fitness keys, suggestions included", () => {
    expect(fitnessKeys.length).toBeGreaterThan(0);
    expect(fitnessKeys.some((key) => key.startsWith("fitness.suggest."))).toBe(true);
  });

  it.each(fitnessKeys)("%s avoids guilt and pressure words", (key) => {
    expect(toneViolations(catalog[key]!, FITNESS_DENY_LIST), `"${key}"`).toEqual([]);
  });

  it.each([
    ["Tu dois ajouter du poids.", "dois"],
    ["Séance manquée hier.", "manqué"],
    ["Pas assez de répétitions.", "pas assez"],
    ["Pas de honte à alléger.", "honte"],
    ["Encore un échec.", "échec"],
  ])("catches a seeded bad string: %s", (text, word) => {
    expect(toneViolations(text, FITNESS_DENY_LIST)).toContain(word);
  });
});

/** 020 FR-033: Projets de code never scolds about the days the owner did not code. */
const CODE_PROJECTS_DENY_LIST = [...DENY_LIST, "série", "dois", "manqué", "depuis trop"];

function codeProjectsToneViolations(entries: Record<string, string>): string[] {
  return Object.entries(entries).flatMap(([key, value]) =>
    CODE_PROJECTS_DENY_LIST.filter((word) => value.toLowerCase().includes(word)).map(
      (word) => `"${key}" contains "${word}"`,
    ),
  );
}

const codeProjectsCopy = Object.fromEntries(
  Object.entries(fr as Record<string, string>).filter(([key]) => key.startsWith("codeProjects.")),
);

describe("projets de code copy tone (020)", () => {
  it("defines codeProjects keys", () => {
    expect(Object.keys(codeProjectsCopy).length).toBeGreaterThan(0);
  });

  it("avoids guilt, streak and duty words", () => {
    expect(codeProjectsToneViolations(codeProjectsCopy)).toEqual([]);
  });

  it("catches a seeded bad string", () => {
    expect(
      codeProjectsToneViolations({ "codeProjects.bad": "Tu dois reprendre ta série !" }),
    ).toEqual(['"codeProjects.bad" contains "série"', '"codeProjects.bad" contains "dois"']);
  });
});

/** 022 FR-025, SC-016: composition copy stays calm, uses « tu », and names no source. */
const COMPOSITION_PREFIXES = [
  "musicPractice.stage.",
  "musicPractice.checklist.",
  "musicPractice.session.",
  "musicPractice.stuck.",
  "musicPractice.approach.",
  "musicPractice.composition.",
  "today.composition.",
  "recap.composition.",
  "celebration.composition",
  "progression.achievement.rule.composition",
];
const COMPOSITION_DENY_LIST = [
  ...DENY_LIST,
  "dois",
  "manqué",
  "pas assez",
  "honte",
  "abandonn",
  "toujours pas",
  "encore rien",
  "vous ",
];

const compositionKeys = Object.keys(fr).filter((key) =>
  COMPOSITION_PREFIXES.some((prefix) => key.startsWith(prefix)),
);

describe("composition copy tone (022)", () => {
  it("covers every family of composition keys", () => {
    for (const prefix of COMPOSITION_PREFIXES) {
      expect(
        compositionKeys.some((key) => key.startsWith(prefix)),
        prefix,
      ).toBe(true);
    }
  });

  it.each(compositionKeys)("%s avoids guilt, pressure and « vous »", (key) => {
    expect(toneViolations(catalog[key]!, COMPOSITION_DENY_LIST), `"${key}"`).toEqual([]);
  });

  const approachTexts = Object.entries(catalog).filter(([key]) =>
    key.startsWith("musicPractice.approach."),
  );

  it.each(approachTexts)("%s names no source (no URL, book, site or method)", (_, text) => {
    const lower = text.toLowerCase();
    expect(lower).not.toMatch(/https?:|www\.|\.com|\.fr\b/);
    for (const word of ["livre", "site", "selon", "méthode de"]) {
      expect(lower, word).not.toContain(word);
    }
  });
});

/** 026 FR-024, SC-008: reading days never count what was not read, nor announce a lost streak. */
const READING_DENY_LIST = [
  ...DENY_LIST,
  "série",
  "dois",
  "manqué",
  "pas lu",
  "pas assez",
  "honte",
  "0 jour",
  "vous ",
];

const readingKeys = Object.keys(fr).filter(
  (key) =>
    key.startsWith("readingDays.") ||
    key.startsWith("today.week.readingDay_") ||
    key === "memories.timeline.kind.reading",
);

describe("reading days copy tone (026)", () => {
  it("covers every family of reading keys", () => {
    for (const prefix of ["readingDays.", "today.week.readingDay_", "memories.timeline."]) {
      expect(
        readingKeys.some((key) => key.startsWith(prefix)),
        prefix,
      ).toBe(true);
    }
  });

  it.each(readingKeys)("%s avoids guilt, streaks and « vous »", (key) => {
    expect(toneViolations(catalog[key]!, READING_DENY_LIST), `"${key}"`).toEqual([]);
  });

  it("catches a seeded bad string", () => {
    expect(toneViolations("Tu n'as pas lu hier : série perdue.", READING_DENY_LIST)).toEqual([
      "perdu",
      "série perdue",
      "série",
      "pas lu",
    ]);
  });
});

/** 028: editing in the page informs, it never scolds about a text left unfinished or refused. */
const EDIT_DENY_LIST = [...DENY_LIST, "dois", "manqué", "pas assez", "honte", "vous "];

const editKeys = Object.keys(fr).filter((key) => key.startsWith("edit."));

describe("direct edit copy tone (028)", () => {
  it("defines edit keys", () => {
    expect(editKeys.length).toBeGreaterThan(0);
  });

  it.each(editKeys)("%s avoids guilt and « vous »", (key) => {
    expect(toneViolations(catalog[key]!, EDIT_DENY_LIST), `"${key}"`).toEqual([]);
  });
});
