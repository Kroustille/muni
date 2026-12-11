import { describe, expect, it } from "vitest";

import {
  codeProjectsActivity,
  readCodeProjectsActivity,
} from "@/application/code-projects/activity-line";
import { PRACTICE_ENTRIES, PRACTICES_SECTION_ROOTS } from "@/components/nav-config";
import { practiceRowView } from "@/components/practices/practice-row";
import {
  OTHER_PROJECT_ID,
  PROJECT_ID,
  archivedProject,
  buildHistory,
  buildProgress,
  buildProject,
  deletedProject,
} from "./fixtures";

const TODAY = "2026-12-10";
const entry = PRACTICE_ENTRIES.find((row) => row.key === "projects")!;

describe("the Pratiques › Projets line (020 US4)", () => {
  it("is an entry after Sport, Musique and Plantes, under the Pratiques slot", () => {
    expect(PRACTICE_ENTRIES.map((row) => row.key)).toEqual([
      "fitness",
      "music-practice",
      "plants",
      "projects",
    ]);
    expect(entry).toMatchObject({
      href: "/projects",
      labelKey: "codeProjects.nav",
      domain: "code",
    });
    expect(PRACTICES_SECTION_ROOTS).toContain("/projects");
    expect(entry.match("/projects/00000000-0000-4000-8000-000000000001")).toBe(true);
  });

  it("says « Note tes projets de code » with no project", () => {
    const activity = codeProjectsActivity([deletedProject()], [], TODAY);
    expect(activity).toEqual({ kind: "none" });
    expect(practiceRowView(entry, activity, TODAY).hint).toBe("Note tes projets de code");
  });

  it("says « Pas encore d'avancée » before the first progress", () => {
    const activity = codeProjectsActivity(
      [buildProject(), archivedProject({ id: OTHER_PROJECT_ID })],
      [],
      TODAY,
    );
    expect(activity).toEqual({ kind: "count", count: 2 });
    expect(practiceRowView(entry, activity, TODAY).hint).toBe("Pas encore d'avancée");
  });

  it("says « Avancé aujourd'hui », then « Dernière avancée : hier » the next day", async () => {
    const progress = await buildHistory(PROJECT_ID, ["2026-12-10", "2026-12-01"]);
    const activity = codeProjectsActivity([buildProject()], progress, TODAY);
    expect(activity).toEqual({ kind: "last", date: TODAY });
    expect(practiceRowView(entry, activity, TODAY).hint).toBe("Avancé aujourd'hui");
    const nextDay = codeProjectsActivity([buildProject()], progress, "2026-12-11");
    expect(practiceRowView(entry, nextDay, "2026-12-11").hint).toBe("Dernière avancée : hier");
  });

  it("says « Dernière avancée : il y a 3 jours », leaving out removed days and deleted projects", async () => {
    const progress = [
      await buildProgress({ progressOn: "2026-12-07" }),
      await buildProgress({ progressOn: "2026-12-09", deletedAt: "2026-12-09T20:00:00.000Z" }),
      await buildProgress({ projectId: OTHER_PROJECT_ID, progressOn: TODAY }),
    ];
    const activity = codeProjectsActivity(
      [buildProject(), deletedProject({ id: OTHER_PROJECT_ID })],
      progress,
      TODAY,
    );
    expect(practiceRowView(entry, activity, TODAY).hint).toBe("Dernière avancée : il y a 3 jours");
  });

  it("reads the device store", async () => {
    const progress = await buildHistory(PROJECT_ID, ["2026-12-08"]);
    const activity = await readCodeProjectsActivity(
      {
        projects: { listProjects: async () => [buildProject()] },
        progress: { listProgress: async () => progress },
      },
      TODAY,
    );
    expect(activity).toEqual({ kind: "last", date: "2026-12-08" });
  });
});
