import { describe, expect, it } from "vitest";

import { createCodeProjectsRecapQuery } from "@/application/code-projects/code-recap-query";
import { collectIdeasRecap } from "@/application/ideas/ideas-recap-query";
import {
  ACHIEVEMENT_RULES,
  type AchievementRuleInputs,
} from "@/application/memories-growth/achievement-rules";
import { codeRecapSummary } from "@/application/recap/code-recap-summary";
import { codeProjectsRecapContributor } from "@/application/recap/contributors/code-projects-contributor";
import { resolvePeriodBounds } from "@/application/recap/period";
import { codeRecapSummaryText } from "@/components/code-projects/code-recap-summary-line";
import type { Item } from "@/domain/item";
import type { RecapAchievement } from "@/domain/recap";

import { memoryCodeProjectStores } from "../code-projects/fixtures";
import { createRecapTestDeps } from "../recap/recap-fixtures";
import {
  ARCHIVED_PROJECT_ID,
  DELETED_PROJECT_ID,
  DEVICE_ONE,
  LIVE_PROJECT_ID,
  UNKNOWN_PROJECT_ID,
  buildProjectIdea,
  everyProject,
  noonOf,
  progressOn,
  stampOn,
} from "./fixtures";

/**
 * 024 T2430 (FR-021): the récap's « Code » line adds the project ideas realized in the period;
 * the « Idées » section and the `ideas_realized` rule count free ideas only.
 */

const NOVEMBER = { startDate: "2026-11-01", endDate: "2026-11-30", timeZone: "Europe/Paris" };
const TODAY = "2026-12-17";

const realizedOn = (day: string, projectId: string | null, text = `Idée du ${day}`): Item =>
  buildProjectIdea({
    text,
    status: "realized",
    projectId,
    realizedOn: projectId === null ? null : day,
    createdAt: `${day}T08:00:00.000Z`,
    statusStamp: stampOn(DEVICE_ONE, noonOf(day)),
  });

async function recapQuery(ideas: Item[]) {
  const stores = memoryCodeProjectStores({
    projects: everyProject(),
    progress: [await progressOn("2026-11-03"), await progressOn("2026-11-10")],
  });
  const items = createRecapTestDeps().items;
  for (const idea of ideas) await items.put(idea, { enqueue: false });
  return { query: createCodeProjectsRecapQuery({ ...stores, items }), items };
}

describe("the récap's code line (FR-021)", () => {
  it("carries each day's realized project ideas on its code line", async () => {
    const { query } = await recapQuery([
      realizedOn("2026-11-10", LIVE_PROJECT_ID, "Export CSV"),
      realizedOn("2026-11-10", LIVE_PROJECT_ID, "Tri par date"),
      realizedOn("2026-11-20", ARCHIVED_PROJECT_ID, "Pied de page"),
    ]);
    const lines = await codeProjectsRecapContributor.collectAchievements(
      createRecapTestDeps({ codeProjects: query }),
      NOVEMBER,
    );
    expect(lines.map((line) => [line.occurredOn, line.codeIdeasRealized])).toEqual([
      ["2026-11-03", undefined],
      ["2026-11-10", 2],
      ["2026-11-20", 1],
    ]);
  });

  it("names those ideas and says which days nobody recorded (027 FR-006)", async () => {
    const csv = realizedOn("2026-11-10", LIVE_PROJECT_ID, "Export CSV");
    const footer = realizedOn("2026-11-20", ARCHIVED_PROJECT_ID, "Pied de page");
    const { query } = await recapQuery([csv, footer]);
    const lines = await codeProjectsRecapContributor.collectAchievements(
      createRecapTestDeps({ codeProjects: query }),
      NOVEMBER,
    );
    expect(lines.map((line) => [line.occurredOn, line.codeIdeas, line.codeDayRecorded])).toEqual([
      ["2026-11-03", undefined, undefined],
      ["2026-11-10", [{ id: csv.id, title: "Export CSV" }], undefined],
      ["2026-11-20", [{ id: footer.id, title: "Pied de page" }], false],
    ]);
  });

  const line = (occurredOn: string, ideas?: number, project = "p1"): RecapAchievement => ({
    domainId: "code",
    occurredOn,
    sortInstant: `${occurredOn}T12:00:00.000Z`,
    title: project,
    sourceCodeProjectId: project,
    ...(ideas === undefined ? {} : { codeIdeasRealized: ideas }),
  });
  const period = (granularity: "day" | "week" | "month", anchorDate: string) =>
    resolvePeriodBounds({ granularity, anchorDate, timeZone: "Europe/Paris" });

  it("sums the ideas of the period, days counted once", () => {
    const lines = [line("2026-11-03"), line("2026-11-10", 2), line("2026-11-10", 1, "p2")];
    const summary = codeRecapSummary(lines, period("month", "2026-11-15"), TODAY);
    expect(summary).toEqual({ kind: "days", count: 2, current: null, ideas: 3 });
    expect(codeRecapSummaryText(summary!)).toBe("2 jours de code, 3 idées réalisées");
  });

  it("keeps the 020 line without ideas, and says the singular", () => {
    expect(
      codeRecapSummaryText(
        codeRecapSummary([line("2026-11-03")], period("month", "2026-11-15"), TODAY)!,
      ),
    ).toBe("1 jour de code");
    expect(
      codeRecapSummaryText(
        codeRecapSummary([line("2026-11-03", 1)], period("month", "2026-11-15"), TODAY)!,
      ),
    ).toBe("1 jour de code, 1 idée réalisée");
  });

  it("adds the ideas after the period's phrase, and to a day's projects", () => {
    const december = [line("2026-12-02", 4), line("2026-12-09", 1)];
    expect(codeRecapSummaryText(codeRecapSummary(december, period("month", TODAY), TODAY)!)).toBe(
      "2 jours de code ce mois-ci, 5 idées réalisées",
    );
    const day = [line(TODAY, 2), line(TODAY, undefined, "p2")];
    expect(codeRecapSummaryText(codeRecapSummary(day, period("day", TODAY), TODAY)!)).toBe(
      "2 projets avancés, 2 idées réalisées",
    );
  });
});

describe("the live projects for the free idea rule", () => {
  it("lists the live projects, archived ones included", async () => {
    const { query } = await recapQuery([]);
    expect(await query.liveProjectIds?.()).toEqual(
      new Set([LIVE_PROJECT_ID, everyProject()[1]!.id, ARCHIVED_PROJECT_ID]),
    );
  });
});

describe("the « Idées » récap counts free ideas only (FR-021)", () => {
  it("leaves out live projects' ideas, archived ones' included, and keeps orphans", async () => {
    const free = realizedOn("2026-11-21", null, "Planter un cerisier");
    const orphan = realizedOn("2026-11-22", UNKNOWN_PROJECT_ID, "Venue d'ailleurs");
    const ofDeletedProject = realizedOn("2026-11-23", DELETED_PROJECT_ID, "D'un projet supprimé");
    const { query, items } = await recapQuery([
      free,
      orphan,
      ofDeletedProject,
      realizedOn("2026-11-10", LIVE_PROJECT_ID),
      realizedOn("2026-11-12", ARCHIVED_PROJECT_ID),
      buildProjectIdea({
        text: "Ouverte, notée en novembre",
        projectId: LIVE_PROJECT_ID,
        projectRank: "a0",
        createdAt: "2026-11-05T08:00:00.000Z",
      }),
    ]);
    const recap = await collectIdeasRecap({ items, codeProjects: query }, NOVEMBER);
    expect(recap?.noted).toBe(3);
    expect(recap?.realized).toBe(3);
    expect(recap?.lines.map((entry) => entry.id).sort()).toEqual(
      [free.id, orphan.id, ofDeletedProject.id].sort(),
    );
  });

  it("counts every idea without the code projects (older composition)", async () => {
    const { items } = await recapQuery([realizedOn("2026-11-10", LIVE_PROJECT_ID)]);
    expect((await collectIdeasRecap({ items }, NOVEMBER))?.realized).toBe(1);
  });
});

describe("the `ideas_realized` rule counts free ideas only (FR-021)", () => {
  const rule = ACHIEVEMENT_RULES.find((candidate) => candidate.ruleId === "ideas_realized")!;
  const inputs = (
    realizedIdeas: Item[],
    codeProjects?: AchievementRuleInputs["codeProjects"],
  ): AchievementRuleInputs => ({
    domainEvents: [],
    seriesIds: new Set(),
    souvenirs: [],
    completedGoals: [],
    realizedIdeas,
    codeProjects,
    timeZone: "Europe/Paris",
  });

  it("skips ideas of live projects, archived ones included", () => {
    const free = realizedOn("2026-11-21", null);
    const orphan = realizedOn("2026-11-22", UNKNOWN_PROJECT_ID);
    const ofDeleted = realizedOn("2026-11-23", DELETED_PROJECT_ID);
    const events = rule.countEvents(
      inputs(
        [
          free,
          orphan,
          ofDeleted,
          realizedOn("2026-11-10", LIVE_PROJECT_ID),
          realizedOn("2026-11-12", ARCHIVED_PROJECT_ID),
        ],
        everyProject(),
      ),
    );
    expect(events.map((event) => event.sortKey.split("|")[1]).sort()).toEqual(
      [free.id, orphan.id, ofDeleted.id].sort(),
    );
  });

  it("counts every idea when no project is known", () => {
    expect(rule.countEvents(inputs([realizedOn("2026-11-10", LIVE_PROJECT_ID)]))).toHaveLength(1);
  });
});
