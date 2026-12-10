import { describe, expect, it } from "vitest";

import { PRACTICE_ENTRIES, type PracticeEntry } from "@/components/nav-config";
import { practiceRowView } from "@/components/practices/practice-row";
import { t } from "@/i18n";

const TODAY = "2026-12-10";

function entry(key: string): PracticeEntry {
  return PRACTICE_ENTRIES.find((candidate) => candidate.key === key)!;
}

describe("Pratiques rows (amended ui-routes, 2026-12-10)", () => {
  it("stay blank while the device store answers, so nothing jumps", () => {
    expect(practiceRowView(entry("fitness"), null, TODAY)).toEqual({ hint: "", href: "/fitness" });
  });

  it("fall back to the static hint when there is nothing to tell", () => {
    expect(practiceRowView(entry("plants"), { kind: "none" }, TODAY)).toEqual({
      hint: t("practices.plants.hint"),
      href: "/plants",
    });
  });

  it("say when the last workout was", () => {
    const view = practiceRowView(entry("fitness"), { kind: "last", date: "2026-12-09" }, TODAY);
    expect(view).toEqual({ hint: "Dernière séance hier", href: "/fitness" });
  });

  it("lead straight back into a workout in progress", () => {
    const view = practiceRowView(entry("fitness"), { kind: "ongoing", id: "w-2" }, TODAY);
    expect(view).toEqual({ hint: "Séance en cours · Reprendre", href: "/fitness/workout/w-2" });
  });

  it("say when music was last practised", () => {
    const view = practiceRowView(
      entry("music-practice"),
      { kind: "last", date: "2026-12-07" },
      TODAY,
    );
    expect(view).toEqual({ hint: "Pratiqué il y a 3 jours", href: "/music-practice" });
  });

  it("say when the plants were last watered, or how many there are", () => {
    expect(practiceRowView(entry("plants"), { kind: "last", date: TODAY }, TODAY).hint).toBe(
      "Dernier arrosage aujourd'hui",
    );
    expect(practiceRowView(entry("plants"), { kind: "count", count: 1 }, TODAY).hint).toBe(
      "1 plante",
    );
    expect(practiceRowView(entry("plants"), { kind: "count", count: 3 }, TODAY).hint).toBe(
      "3 plantes",
    );
  });

  it("keep the static hint for a fact the entry has no line for", () => {
    expect(practiceRowView(entry("music-practice"), { kind: "count", count: 2 }, TODAY)).toEqual({
      hint: t("practices.musicPractice.hint"),
      href: "/music-practice",
    });
    expect(practiceRowView(entry("plants"), { kind: "ongoing", id: "x" }, TODAY)).toEqual({
      hint: t("practices.plants.hint"),
      href: "/plants",
    });
  });
});
