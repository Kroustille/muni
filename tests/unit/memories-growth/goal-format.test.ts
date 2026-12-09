import { describe, expect, it } from "vitest";

import type { AnnualGoalSummary } from "@/application/memories-growth/goal-use-cases";
import { virtualGoalsFrom } from "@/application/memories-growth/virtual-goals";
import {
  countedEventView,
  goalEntryHref,
  goalEntryTitle,
  goalErrorMessage,
  goalGaugeColor,
  goalPeriodLabel,
  goalPhaseLine,
  goalRatio,
  goalResultLine,
} from "@/components/progression/goal-format";
import { buildGoal } from "./fixtures";

const TODAY = "2026-11-20";
const progress = (count: number, target: number | null, isComplete = false) => ({
  count,
  target,
  isComplete,
});

describe("goal period labels", () => {
  it("names each kind of period in French", () => {
    const label = (periodKind: Parameters<typeof buildGoal>[0]) =>
      goalPeriodLabel(buildGoal(periodKind), TODAY);
    expect(label({ periodKind: "week", startDate: "2026-11-16", endDate: "2026-11-22" })).toBe(
      "Semaine du 16 nov.",
    );
    expect(label({})).toBe("Novembre 2026");
    expect(label({ periodKind: "quarter", startDate: "2026-10-01", endDate: "2026-12-31" })).toBe(
      "4e trimestre 2026",
    );
    expect(label({ periodKind: "quarter", startDate: "2027-01-01", endDate: "2027-03-31" })).toBe(
      "1er trimestre 2027",
    );
    expect(label({ periodKind: "year", startDate: "2026-01-01", endDate: "2026-12-31" })).toBe(
      "Année 2026",
    );
    expect(label({ periodKind: "custom", startDate: "2026-11-03", endDate: "2027-01-15" })).toBe(
      "Du 3 nov. au 15 janv. 2027",
    );
  });

  it("says where the goal stands in time", () => {
    const goal = buildGoal();
    expect(goalPhaseLine(goal, { completedOn: null }, "current", TODAY)).toBe("Jusqu'au 30 nov.");
    expect(goalPhaseLine(goal, { completedOn: "2026-11-19" }, "current", TODAY)).toBe(
      "Atteint le 19 nov.",
    );
    expect(goalPhaseLine(goal, { completedOn: "2025-12-01" }, "ended", TODAY)).toBe(
      "Atteint le 1er déc. 2025",
    );
    expect(goalPhaseLine(goal, { completedOn: null }, "upcoming", TODAY)).toBe(
      "Commence le 1er nov.",
    );
    expect(goalPhaseLine(goal, { completedOn: null }, "ended", TODAY)).toBe(
      "Période terminée le 30 nov.",
    );
  });
});

describe("goal result lines (never framed as failure)", () => {
  it("counts while the period runs and celebrates calmly once reached", () => {
    const goal = buildGoal();
    expect(goalResultLine(goal, progress(1, 3), "current")).toBe("1 sur 3");
    expect(goalResultLine(goal, progress(3, 3, true), "current")).toBe(
      "3 sur 3 — objectif atteint",
    );
  });

  it("closes an unmet period warmly", () => {
    expect(
      goalResultLine(buildGoal({ periodKind: "year" }), progress(8, 12), "ended"),
    ).toBe("8 sur 12 — belle année de lecture");
    expect(
      goalResultLine(buildGoal({ metric: "recipes" }), progress(2, 5), "ended"),
    ).toBe("2 sur 5 — beau mois en cuisine");
    expect(
      goalResultLine(
        buildGoal({ targetKind: "checkin_count", metric: null, periodKind: "week" }),
        progress(2, 3),
        "ended",
      ),
    ).toBe("2 sur 3 — chaque pas compte");
  });

  it("speaks of done goals without numbers", () => {
    const done = buildGoal({ targetKind: "done", metric: null, targetCount: null });
    expect(goalResultLine(done, progress(1, 1, true), "current")).toBe("Fait — objectif atteint");
    expect(goalResultLine(done, progress(0, 1), "current")).toBe("À ton rythme");
    expect(goalResultLine(done, progress(0, 1), "ended")).toBe("Période terminée");
  });

  it("measures the bar as a share of the target", () => {
    expect(goalRatio(progress(1, 4))).toBe(0.25);
    expect(goalRatio(progress(6, 4))).toBe(1);
    expect(goalRatio(progress(3, null))).toBe(0);
  });
});

describe("goal entries", () => {
  it("titles annual goals like 002/003 and links them to their own screen", () => {
    const [reading, watching] = virtualGoalsFrom({
      readingGoals: [{ year: 2026, targetCount: 20 }],
      watchGoals: [{ year: 2026, targetCount: 1 }],
      fromYear: 2026,
    });
    const entry = (goal: typeof reading): AnnualGoalSummary => ({
      source: "annual",
      goal: goal!,
      progress: { count: 0, target: 1, isComplete: false, completedOn: null, countedEvents: [] },
      phase: "current",
    });
    expect(goalEntryTitle(entry(reading))).toBe("20 livres en 2026");
    expect(goalEntryTitle(entry(watching))).toBe("1 film ou série en 2026");
    expect(goalEntryHref(entry(reading))).toBe("/books/insights");
  });

  it("colours the gauge by domain, aube for souvenirs and manual goals", () => {
    expect(goalGaugeColor({ metric: "books" })).toBe("var(--livre)");
    expect(goalGaugeColor({ metric: "souvenirs" })).toBe("var(--aube-vif)");
    expect(goalGaugeColor({ metric: null })).toBe("var(--aube-vif)");
  });

  it("describes counted events with the Fil de vie labels and links", () => {
    expect(
      countedEventView(
        {
          kind: "domain",
          occurredOn: "2026-11-02",
          sortInstant: "2026-11-02T10:00:00.000Z",
          achievement: {
            domainId: "book",
            occurredOn: "2026-11-02",
            sortInstant: "2026-11-02T10:00:00.000Z",
            title: "L'Anomalie",
            deepLinkHref: "/items/b1",
          },
        },
        0,
      ),
    ).toMatchObject({ label: "Livre terminé", title: "L'Anomalie", href: "/items/b1" });
    expect(
      countedEventView(
        {
          kind: "souvenir",
          occurredOn: "2026-11-03",
          sortInstant: "x",
          souvenirId: "s1",
          title: "Concert",
        },
        1,
      ),
    ).toMatchObject({ label: "Souvenir", href: "/souvenirs/s1" });
  });

  it("maps every error code to a French sentence", () => {
    expect(goalErrorMessage("title_required")).toBe("Le titre est obligatoire.");
    expect(goalErrorMessage("outside_period")).toBe("Choisis un jour de la période de l'objectif.");
  });
});
