import { describe, expect, it } from "vitest";

import { searchCodeProjects } from "@/application/code-projects/project-search";
import { OTHER_PROJECT_ID, archivedProject, buildProject, deletedProject } from "./fixtures";

const THIRD = "00000000-0000-4000-8000-000000000003";

describe("searchCodeProjects (020 FR-032)", () => {
  const projects = [
    buildProject({ name: "Carnet de recettes" }),
    archivedProject({ id: OTHER_PROJECT_ID, name: "Ancien carnet" }),
    deletedProject({ id: THIRD, name: "Carnet supprimé" }),
  ];

  it("finds live and archived projects by name, ignoring case and accents, in French order", () => {
    expect(searchCodeProjects(projects, "CARNET").map((project) => project.name)).toEqual([
      "Ancien carnet",
      "Carnet de recettes",
    ]);
    expect(searchCodeProjects(projects, "récettes").map((project) => project.name)).toEqual([
      "Carnet de recettes",
    ]);
  });

  it("finds nothing for an empty query or a deleted project's name", () => {
    expect(searchCodeProjects(projects, "  ")).toEqual([]);
    expect(searchCodeProjects(projects, "supprimé")).toEqual([]);
  });
});
