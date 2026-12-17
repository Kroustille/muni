import { describe, expect, it } from "vitest";

import {
  codeProjectsActivity,
  readCodeProjectsActivity,
} from "@/application/code-projects/activity-line";
import { createCodeProjectsRecapQuery } from "@/application/code-projects/code-recap-query";
import { lastProgressOn, summarizeProjects } from "@/application/code-projects/derived";
import { progressSummary, projectHistory } from "@/application/code-projects/history";
import { daysByProject, projectDays } from "@/application/code-projects/project-days";
import { selectTodayProjects } from "@/application/code-projects/today-projects";
import { codeProgressId } from "@/domain/code-progress";
import type { Item } from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";

import { memoryCodeProjectStores } from "../code-projects/fixtures";
import {
  DELETED_PROJECT_ID,
  DEVICE_TWO,
  LIVE_PROJECT_ID,
  OTHER_PROJECT_ID,
  TODAY,
  YESTERDAY,
  buildProjectIdea,
  deletedOne,
  liveProject,
  noonOf,
  otherProject,
  progressOn,
  progressWithNote,
  stampOn,
} from "./fixtures";

/**
 * 024 T2414 (plan § Days of progress): a project's days are the union of its progress rows and the
 * days its live ideas were realized on, each day counted once; every reader of « days » reads it.
 */

const realized = (day: string, text = `Idée du ${day}`, projectId = LIVE_PROJECT_ID): Item =>
  buildProjectIdea({ text, status: "realized", projectId, realizedOn: day });

describe("projectDays", () => {
  it("unites recorded days and realization days, counting a day once", async () => {
    const recorded = await progressWithNote(TODAY);
    const days = projectDays(
      [recorded, await progressOn("2026-12-10")],
      [realized(TODAY, "Export CSV"), realized(TODAY, "Tri par date"), realized(YESTERDAY)],
    );
    expect([...days.keys()].sort()).toEqual(["2026-12-10", YESTERDAY, TODAY]);
    const today = days.get(TODAY)!;
    expect(today.progress).toEqual(recorded);
    expect(today.ideas.map((idea) => idea.title)).toEqual(["Export CSV", "Tri par date"]);
    expect(days.get(YESTERDAY)!.day).toBe(YESTERDAY);
    expect(days.get(YESTERDAY)!.progress).toBeUndefined();
    expect(days.get("2026-12-10")!.ideas).toEqual([]);
  });

  it("leaves out removed rows, deleted ideas and ideas that are not realized", async () => {
    const days = projectDays(
      [await progressOn("2026-12-01", { deletedAt: "2026-12-02T10:00:00.000Z" })],
      [
        { ...realized("2026-12-03"), deletedAt: "2026-12-04T10:00:00.000Z" },
        buildProjectIdea({ projectId: LIVE_PROJECT_ID, realizedOn: "2026-12-05" }),
        buildProjectIdea({ status: "archived", projectId: LIVE_PROJECT_ID }),
      ],
    );
    expect(days.size).toBe(0);
  });

  it("counts an idea an older tab realized on its status stamp's day", () => {
    const wall = noonOf("2026-12-12");
    const idea = buildProjectIdea({
      status: "realized",
      projectId: LIVE_PROJECT_ID,
      statusStamp: stampOn(DEVICE_TWO, wall),
    });
    expect([...projectDays([], [idea]).keys()]).toEqual([localCalendarDate(wall)]);
  });

  it("groups the days of several projects", async () => {
    const byProject = daysByProject(
      [
        await progressOn("2026-12-01"),
        await progressOn("2026-12-02", { projectId: OTHER_PROJECT_ID }),
      ],
      [
        realized("2026-12-03"),
        realized("2026-12-04", "Autre", OTHER_PROJECT_ID),
        realized("2026-12-05", "Libre", null as never),
      ],
    );
    expect([...byProject.get(LIVE_PROJECT_ID)!.keys()].sort()).toEqual([
      "2026-12-01",
      "2026-12-03",
    ]);
    expect([...byProject.get(OTHER_PROJECT_ID)!.keys()].sort()).toEqual([
      "2026-12-02",
      "2026-12-04",
    ]);
    expect(byProject.size).toBe(2);
  });
});

describe("readers of days count realization days", () => {
  it("lastProgressOn", async () => {
    expect(lastProgressOn([await progressOn("2026-12-01")], [realized("2026-12-09")])).toBe(
      "2026-12-09",
    );
    expect(lastProgressOn([], [realized("2026-12-09")])).toBe("2026-12-09");
    expect(lastProgressOn([await progressOn("2026-12-10")], [realized("2026-12-09")])).toBe(
      "2026-12-10",
    );
  });

  it("summarizeProjects: today, totals and month, a day with a row and ideas counted once", async () => {
    const [summary] = summarizeProjects(
      [liveProject()],
      [await progressOn(TODAY), await progressOn("2026-11-28")],
      TODAY,
      [realized(TODAY), realized(TODAY, "Deux"), realized("2026-12-02"), realized("2026-11-20")],
    );
    expect(summary).toMatchObject({
      lastProgressOn: TODAY,
      recordedToday: true,
      daysTotal: 4,
      daysThisMonth: 2,
    });
  });

  it("summarizeProjects: an idea-only today shows « ✓ Aujourd'hui » and sorts the project first", async () => {
    const summaries = summarizeProjects(
      [liveProject(), otherProject()],
      [await progressOn("2026-12-15", { projectId: OTHER_PROJECT_ID })],
      TODAY,
      [realized(TODAY)],
    );
    expect(summaries.map((row) => [row.project.id, row.recordedToday, row.daysTotal])).toEqual([
      [LIVE_PROJECT_ID, true, 1],
      [OTHER_PROJECT_ID, false, 1],
    ]);
  });

  it("projectHistory and progressSummary list each day once, with its ideas", async () => {
    const note = await progressWithNote(YESTERDAY);
    const ideas = [
      realized(TODAY, "Export CSV"),
      realized(YESTERDAY, "Tri"),
      realized(YESTERDAY, "Icône"),
    ];
    const history = projectHistory([note, await progressOn("2026-11-30")], 60, ideas);
    expect(history.total).toBe(3);
    const [december, november] = history.months;
    expect(
      december!.days.map((row) => [row.progressOn, row.note, row.ideas.map((i) => i.title)]),
    ).toEqual([
      [TODAY, null, ["Export CSV"]],
      [YESTERDAY, "Refonte du login", ["Tri", "Icône"]],
    ]);
    expect(december!.days[0]!.progress).toBeNull();
    expect(december!.days[1]!.progress).toEqual(note);
    expect(december!.days[1]!.id).toBe(note.id);
    expect(november!.days.map((row) => row.progressOn)).toEqual(["2026-11-30"]);
    expect(progressSummary([note], TODAY, ideas)).toEqual({ total: 2, thisMonth: 2 });
    expect(progressSummary([], TODAY, [])).toBeNull();
  });

  it("selectTodayProjects keeps a project whose only recent day is an idea's", async () => {
    const old = liveProject({ createdAt: "2026-09-01T08:00:00.000Z" });
    expect(selectTodayProjects([old], [], TODAY)).toEqual([]);
    const [row] = selectTodayProjects([old], [], TODAY, [realized(YESTERDAY)]);
    expect(row).toMatchObject({ lastProgressOn: YESTERDAY, recordedToday: false });
  });

  it("codeProjectsActivity reads an idea-only day as the last progress", async () => {
    expect(codeProjectsActivity([liveProject()], [], TODAY, [realized(TODAY)])).toEqual({
      kind: "last",
      date: TODAY,
    });
    expect(
      await readCodeProjectsActivity(
        {
          projects: { listProjects: async () => [liveProject()] },
          progress: { listProgress: async () => [] },
          ideas: { listIdeas: async () => [realized(YESTERDAY)] },
        },
        TODAY,
      ),
    ).toEqual({ kind: "last", date: YESTERDAY });
  });
});

describe("createCodeProjectsRecapQuery with ideas", () => {
  async function query(ideas: Item[]) {
    const stores = memoryCodeProjectStores({
      projects: [liveProject(), deletedOne()],
      progress: [
        await progressWithNote("2026-12-05"),
        await progressOn("2026-12-06", { projectId: DELETED_PROJECT_ID }),
      ],
    });
    return createCodeProjectsRecapQuery({
      ...stores,
      items: { query: async () => ideas },
    });
  }

  it("returns one row per project day, idea-only days under the id their row would have", async () => {
    const ideas = [
      realized("2026-12-05", "Export CSV"),
      realized("2026-12-08", "Tri"),
      realized("2026-12-08", "Icône"),
      realized("2026-12-07", "Supprimé", DELETED_PROJECT_ID),
      buildProjectIdea({ text: "Libre", status: "realized", realizedOn: "2026-12-09" }),
    ];
    const rows = await (await query(ideas)).listProgressInRange("2026-12-01", "2026-12-31");
    expect(
      rows.map((row) => [
        row.progressOn,
        row.projectName,
        row.note,
        row.parentDeleted,
        row.realizedIdeas?.map((i) => i.title),
      ]),
    ).toEqual([
      ["2026-12-05", "Muni", "Refonte du login", false, ["Export CSV"]],
      ["2026-12-06", "Brouillon", null, true, []],
      ["2026-12-07", "Brouillon", null, true, ["Supprimé"]],
      ["2026-12-08", "Muni", null, false, ["Tri", "Icône"]],
    ]);
    expect(rows[3]!.id).toBe(await codeProgressId(LIVE_PROJECT_ID, "2026-12-08"));
    expect(rows[0]!.id).toBe(await codeProgressId(LIVE_PROJECT_ID, "2026-12-05"));
  });

  it("keeps the range on realization days", async () => {
    const rows = await (
      await query([realized("2026-11-30")])
    ).listProgressInRange("2026-12-01", "2026-12-31");
    expect(rows.map((row) => row.progressOn)).toEqual(["2026-12-05", "2026-12-06"]);
  });
});
