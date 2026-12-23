import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import fr from "@/i18n/fr.json";

/**
 * 028 SC-002, the closing guard: a page is edited where it is read. « Modifier » and
 * « Enregistrer » stay only where nothing that exists is edited, each with its reason.
 */
const WORDS = ["Modifier", "Enregistrer"];

/** `file > key`, once per use. */
const STAYS: Readonly<Record<string, { uses: number; why: string }>> = {
  "components/fitness/workout-screen.tsx > fitness.workout.edit": {
    uses: 2,
    why: "a finished workout: its sets, exercises and date (decision 7), as a button and in « ⋯ »",
  },
  "components/plants/plant-care-actions.tsx > plants.care.save": {
    uses: 1,
    why: "records a new care",
  },
  "components/plants/vegetable-culture-detail.tsx > plants.action.save": {
    uses: 1,
    why: "records a new milestone",
  },
  "components/music-practice/composition-sheets.tsx > action.save": {
    uses: 1,
    why: "records a new session, « Séance passée »",
  },
  "components/music-practice/stuck-sheet.tsx > action.save": {
    uses: 1,
    why: "records a new session, « Noter un essai »",
  },
  "components/reading-days/where-are-you-sheet.tsx > action.save": {
    uses: 1,
    why: "records the page of a reading day, asked right after « J'ai lu aujourd'hui »",
  },
  "components/code-projects/note-sheet.tsx > action.save": {
    uses: 1,
    why: "on Aujourd'hui, words about the day just recorded; the project's page edits them in place",
  },
  "components/wishlist/share-sheet.tsx > action.save": {
    uses: 1,
    why: "the name a public share shows to others",
  },
};

const SRC = join(process.cwd(), "src");
const KEYS = Object.entries(fr)
  .filter(([, value]) => WORDS.includes(value))
  .map(([key]) => key);

function screens(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return screens(path);
    return /\.tsx?$/u.test(name) ? [path] : [];
  });
}

/** Every use of a key that reads « Modifier » or « Enregistrer », comments aside. */
function usesOf(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");
  return KEYS.flatMap((key) =>
    Array.from(
      {
        length: code.split(new RegExp(`["'\`]${key.replaceAll(".", "\\.")}["'\`]`, "u")).length - 1,
      },
      () => key,
    ),
  );
}

function found(): Record<string, number> {
  const uses: Record<string, number> = {};
  for (const path of ["components", "app"].flatMap((dir) => screens(join(SRC, dir)))) {
    const file = relative(SRC, path).replaceAll("\\", "/");
    for (const key of usesOf(readFileSync(path, "utf8"))) {
      const name = `${file} > ${key}`;
      uses[name] = (uses[name] ?? 0) + 1;
    }
  }
  return uses;
}

describe("« Modifier » and « Enregistrer » in the screens (028 SC-002)", () => {
  const uses = found();

  it("has no new one", () => {
    const added = Object.entries(uses)
      .filter(([use, count]) => count > (STAYS[use]?.uses ?? 0))
      .map(([use]) => use);
    expect(
      added,
      "a page is edited where it is read, without « Modifier » nor « Enregistrer »: use a field of src/components/direct-edit (docs/design-specification.md, « Detail pages »). If it creates or records something new, add it to STAYS with its reason",
    ).toEqual([]);
  });

  it("keeps no reason for one that is gone", () => {
    const gone = Object.entries(STAYS)
      .filter(([use, { uses: count }]) => count > (uses[use] ?? 0))
      .map(([use]) => use);
    expect(gone, "remove it from STAYS").toEqual([]);
  });

  it("sees the words whatever the quotes, and not in a comment", () => {
    expect(usesOf(`t("action.save"); t('plants.care.save'); t(\`action.save\`)`).sort()).toEqual([
      "action.save",
      "action.save",
      "plants.care.save",
    ]);
    expect(usesOf(`// t("action.save")\n/* t("action.edit") */ t("action.saved")`)).toEqual([]);
  });
});
