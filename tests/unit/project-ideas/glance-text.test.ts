import { describe, expect, it } from "vitest";

import {
  projectIdeaGlanceText,
  projectIdeaNextText,
} from "@/components/code-projects/code-projects-format";
import { projectIdeaGlances } from "@/domain/ideas/project-ideas";

import {
  LIVE_PROJECT_ID,
  OTHER_PROJECT_ID,
  buildProjectIdea,
  projectIdeasInEveryState,
} from "./fixtures";

/** 024 US3 (FR-018, FR-019): the glance lines of the projects list and Aujourd'hui. */
describe("project idea glance lines", () => {
  it("counts the open ideas with real plurals and names the next one", () => {
    const ideas = Object.values(projectIdeasInEveryState());
    const glance = projectIdeaGlances(ideas).get(LIVE_PROJECT_ID) ?? null;
    expect(projectIdeaGlanceText(glance)).toBe(
      "2 idées · Prochaine : Tri par date dans les souvenirs",
    );
    expect(projectIdeaNextText(glance)).toBe("Prochaine : Tri par date dans les souvenirs");
  });

  it("says « 1 idée » for one", () => {
    const glance = projectIdeaGlances([
      buildProjectIdea({
        text: "Imprimer une recette",
        projectId: OTHER_PROJECT_ID,
        projectRank: "a0",
      }),
    ]).get(OTHER_PROJECT_ID)!;
    expect(projectIdeaGlanceText(glance)).toBe("1 idée · Prochaine : Imprimer une recette");
  });

  it("uses the idea's display title (its first line)", () => {
    const glance = projectIdeaGlances([
      buildProjectIdea({
        text: "Export CSV\navec les notes et les dates",
        projectId: OTHER_PROJECT_ID,
        projectRank: "a0",
      }),
    ]).get(OTHER_PROJECT_ID)!;
    expect(projectIdeaNextText(glance)).toBe("Prochaine : Export CSV");
  });

  it("has no line without open ideas", () => {
    expect(projectIdeaGlanceText(null)).toBeNull();
    expect(projectIdeaGlanceText({ openCount: 0, next: null })).toBeNull();
    expect(projectIdeaNextText(undefined)).toBeNull();
    expect(projectIdeaNextText({ openCount: 0, next: null })).toBeNull();
  });
});
