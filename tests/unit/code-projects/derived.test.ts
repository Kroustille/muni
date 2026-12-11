import { describe, expect, it } from "vitest";

import {
  lastProgressOn,
  proposeNameFromUrl,
  summarizeProjects,
} from "@/application/code-projects/derived";
import {
  OTHER_PROJECT_ID,
  PROJECT_ID,
  buildHistory,
  buildProgress,
  buildProject,
  daysBack,
  deletedProject,
} from "./fixtures";

const TODAY = "2026-12-10";
/** Creation instants between 00:00 and 10:59 UTC fall on the same day in UTC and Auckland. */
const created = (day: string) => `${day}T08:00:00.000Z`;

describe("lastProgressOn", () => {
  it("is the newest live day, or null", async () => {
    const rows = [
      await buildProgress({ progressOn: "2026-12-01" }),
      await buildProgress({ progressOn: "2026-12-08" }),
      await buildProgress({ progressOn: "2026-12-09", deletedAt: "2026-12-09T20:00:00.000Z" }),
    ];
    expect(lastProgressOn(rows)).toBe("2026-12-08");
    expect(lastProgressOn([])).toBeNull();
  });
});

describe("summarizeProjects", () => {
  it("derives last progress, today, totals and this month's days", async () => {
    const history = await buildHistory(PROJECT_ID, ["2026-12-10", "2026-12-02", "2026-11-28"]);
    const [summary] = summarizeProjects([buildProject()], history, TODAY);
    expect(summary).toMatchObject({
      lastProgressOn: "2026-12-10",
      recordedToday: true,
      daysTotal: 3,
      daysThisMonth: 2,
      sortDay: "2026-12-10",
    });
  });

  it("sorts by last progress, else creation day, then by name in French order", async () => {
    const projects = [
      buildProject({
        id: "00000000-0000-4000-8000-00000000000a",
        name: "Zèbre",
        createdAt: created("2026-12-01"),
      }),
      buildProject({
        id: "00000000-0000-4000-8000-00000000000b",
        name: "écureuil",
        createdAt: created("2026-12-01"),
      }),
      buildProject({
        id: "00000000-0000-4000-8000-00000000000c",
        name: "Budget",
        createdAt: created("2026-11-01"),
      }),
      buildProject({
        id: "00000000-0000-4000-8000-00000000000d",
        name: "Carnet",
        createdAt: created("2026-10-01"),
      }),
    ];
    const progress = [
      await buildProgress({
        projectId: "00000000-0000-4000-8000-00000000000c",
        progressOn: "2026-12-09",
      }),
      await buildProgress({
        projectId: "00000000-0000-4000-8000-00000000000d",
        progressOn: "2026-12-04",
      }),
    ];
    const order = summarizeProjects(projects, progress, TODAY).map((row) => row.project.name);
    expect(order).toEqual(["Budget", "Carnet", "écureuil", "Zèbre"]);
  });

  it("leaves out deleted projects and their progress", async () => {
    const progress = [
      await buildProgress({ projectId: PROJECT_ID }),
      await buildProgress({ projectId: OTHER_PROJECT_ID }),
    ];
    const summaries = summarizeProjects(
      [deletedProject(), buildProject({ id: OTHER_PROJECT_ID, name: "Budget" })],
      progress,
      TODAY,
    );
    expect(summaries.map((row) => row.project.id)).toEqual([OTHER_PROJECT_ID]);
    expect(summaries[0]?.daysTotal).toBe(1);
  });

  it("groups 50 projects × 100 days in well under 300 ms (SC-006)", async () => {
    const projects = Array.from({ length: 50 }, (_, n) =>
      buildProject({
        id: `00000000-0000-4000-8000-${String(n + 1).padStart(12, "0")}`,
        name: `Projet ${n}`,
      }),
    );
    const progress = (
      await Promise.all(projects.map((project) => buildHistory(project.id, daysBack(TODAY, 100))))
    ).flat();
    const start = performance.now();
    const summaries = summarizeProjects(projects, progress, TODAY);
    const elapsed = performance.now() - start;
    expect(summaries).toHaveLength(50);
    expect(summaries[0]?.daysTotal).toBe(100);
    expect(elapsed).toBeLessThan(300);
  });
});

describe("proposeNameFromUrl", () => {
  it("takes the last path segment, decoded, without .git or a trailing slash", () => {
    expect(proposeNameFromUrl("https://forge.example/someone/carnet")).toBe("carnet");
    expect(proposeNameFromUrl("https://forge.example/someone/carnet.git")).toBe("carnet");
    expect(proposeNameFromUrl("https://forge.example/someone/carnet/")).toBe("carnet");
    expect(proposeNameFromUrl("https://forge.example/someone/outil%20de%20budget")).toBe(
      "outil de budget",
    );
    expect(proposeNameFromUrl("https://forge.example/a/b?tab=readme#top")).toBe("b");
  });

  it("proposes nothing for a bare host or an invalid link", () => {
    expect(proposeNameFromUrl("https://forge.example/")).toBeNull();
    expect(proposeNameFromUrl("forge.example/x")).toBeNull();
    expect(proposeNameFromUrl("javascript:alert(1)")).toBeNull();
    expect(proposeNameFromUrl("https://forge.example/%E0%A4%A")).toBe("%E0%A4%A");
  });
});
