import { describe, expect, it } from "vitest";

import { searchIdeaProjectName } from "@/application/search";

import {
  ARCHIVED_PROJECT_ID,
  DELETED_PROJECT_ID,
  LIVE_PROJECT_ID,
  UNKNOWN_PROJECT_ID,
  buildProjectIdea,
  everyProject,
} from "../project-ideas/fixtures";

/** 024 T2432 (FR-023): an idea found by search shows its project's name. */
describe("searchIdeaProjectName", () => {
  const projects = everyProject();

  it("names the live project of a project idea, archived ones included", () => {
    expect(searchIdeaProjectName(buildProjectIdea({ projectId: LIVE_PROJECT_ID }), projects)).toBe(
      "Muni",
    );
    expect(
      searchIdeaProjectName(buildProjectIdea({ projectId: ARCHIVED_PROJECT_ID }), projects),
    ).toBe("Vieux site");
  });

  it("names nothing for a free idea, an orphan or another type", () => {
    expect(searchIdeaProjectName(buildProjectIdea(), projects)).toBeNull();
    expect(
      searchIdeaProjectName(buildProjectIdea({ projectId: DELETED_PROJECT_ID }), projects),
    ).toBeNull();
    expect(
      searchIdeaProjectName(buildProjectIdea({ projectId: UNKNOWN_PROJECT_ID }), projects),
    ).toBeNull();
    expect(
      searchIdeaProjectName(
        { ...buildProjectIdea({ projectId: LIVE_PROJECT_ID }), type: "book" },
        projects,
      ),
    ).toBeNull();
  });
});
