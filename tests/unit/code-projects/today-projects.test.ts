import { describe, expect, it } from "vitest";

import {
  TODAY_PROJECTS_MAX,
  selectTodayProjects,
} from "@/application/code-projects/today-projects";
import { archivedProject, buildHistory, buildProject, deletedProject } from "./fixtures";

const TODAY = "2026-12-10";
const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;

describe("selectTodayProjects (020 FR-024)", () => {
  it("keeps live projects touched within 30 days, newest first, at most 3", async () => {
    const projects = [
      buildProject({ id: id(1), name: "Carnet" }),
      buildProject({ id: id(2), name: "Budget" }),
      buildProject({ id: id(3), name: "Muni" }),
      buildProject({ id: id(4), name: "Lampe" }),
      buildProject({ id: id(5), name: "Vieux site" }),
    ];
    const progress = [
      ...(await buildHistory(id(1), ["2026-12-04"])),
      ...(await buildHistory(id(2), ["2026-12-09", "2026-11-02"])),
      ...(await buildHistory(id(3), ["2026-12-10"])),
      ...(await buildHistory(id(4), ["2026-11-20"])),
      // Two months ago.
      ...(await buildHistory(id(5), ["2026-10-08"])),
    ];
    const rows = selectTodayProjects(projects, progress, TODAY);
    expect(TODAY_PROJECTS_MAX).toBe(3);
    expect(rows.map((row) => row.project.name)).toEqual(["Muni", "Budget", "Carnet"]);
    expect(rows[0]?.recordedToday).toBe(true);
  });

  it("counts the 30th day back in and the 31st out", async () => {
    const projects = [
      buildProject({ id: id(1), name: "Juste" }),
      buildProject({ id: id(2), name: "Trop vieux" }),
    ];
    const progress = [
      ...(await buildHistory(id(1), ["2026-11-10"])),
      ...(await buildHistory(id(2), ["2026-11-09"])),
    ];
    expect(selectTodayProjects(projects, progress, TODAY).map((row) => row.project.name)).toEqual([
      "Juste",
    ]);
  });

  it("uses the creation day when a project has no progress", () => {
    const projects = [
      buildProject({ id: id(1), name: "Tout neuf", createdAt: "2026-12-09T09:00:00.000Z" }),
      buildProject({ id: id(2), name: "Oublié", createdAt: "2026-09-01T09:00:00.000Z" }),
    ];
    expect(selectTodayProjects(projects, [], TODAY).map((row) => row.project.name)).toEqual([
      "Tout neuf",
    ]);
  });

  it("leaves out archived and deleted projects", async () => {
    const projects = [
      archivedProject({ id: id(1), name: "Archivé" }),
      deletedProject({ id: id(2), name: "Supprimé" }),
    ];
    const progress = [
      ...(await buildHistory(id(1), ["2026-12-09"])),
      ...(await buildHistory(id(2), ["2026-12-09"])),
    ];
    expect(selectTodayProjects(projects, progress, TODAY)).toEqual([]);
  });
});
