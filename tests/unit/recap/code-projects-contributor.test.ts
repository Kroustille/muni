import { describe, expect, it } from "vitest";

import { createCodeProjectsRecapQuery } from "@/application/code-projects/code-recap-query";
import type { CodeProjectsRecapRepository } from "@/application/ports/code-projects-recap-repository";
import { codeProjectsRecapContributor } from "@/application/recap/contributors/code-projects-contributor";
import { RECAP_CONTRIBUTORS } from "@/application/recap/contributors";
import { RECAP_DOMAIN_IDS, RECAP_SECTION_LABEL_FR, recapAchievementKey } from "@/domain/recap";
import {
  OTHER_PROJECT_ID,
  PROJECT_ID,
  buildHistory,
  buildProgress,
  buildProject,
  deletedProject,
  memoryCodeProjectStores,
} from "../code-projects/fixtures";
import { createRecapTestDeps } from "./recap-fixtures";

const DECEMBER = { startDate: "2026-12-01", endDate: "2026-12-31", timeZone: "Europe/Paris" };

async function query() {
  const stores = memoryCodeProjectStores({
    projects: [
      buildProject({ name: "Carnet" }),
      deletedProject({ id: OTHER_PROJECT_ID, name: "Supprimé" }),
    ],
    progress: [
      ...(await buildHistory(PROJECT_ID, ["2026-11-30", "2026-12-02"])),
      await buildProgress({ progressOn: "2026-12-05", note: "Import des recettes" }),
      await buildProgress({ progressOn: "2026-12-06", deletedAt: "2026-12-06T20:00:00.000Z" }),
      ...(await buildHistory(OTHER_PROJECT_ID, ["2026-12-03"])),
    ],
  });
  return createCodeProjectsRecapQuery(stores);
}

describe("code projects récap (020 US5)", () => {
  it("is the « Code » domain, last, with its contributor registered", () => {
    expect(RECAP_DOMAIN_IDS.at(-1)).toBe("code");
    expect(RECAP_SECTION_LABEL_FR.code).toBe("Code");
    expect(RECAP_CONTRIBUTORS.at(-1)).toBe(codeProjectsRecapContributor);
    expect(codeProjectsRecapContributor.domainId).toBe("code");
  });

  it("reads live progress in range with its project, marking a deleted project's rows", async () => {
    const rows = await (await query()).listProgressInRange("2026-12-01", "2026-12-31");
    expect(
      rows.map((row) => [row.progressOn, row.projectName, row.note, row.parentDeleted]),
    ).toEqual([
      ["2026-12-02", "Carnet", null, false],
      ["2026-12-03", "Supprimé", null, true],
      ["2026-12-05", "Carnet", "Import des recettes", false],
    ]);
    expect(rows.every((row) => row.recorded)).toBe(true);
  });

  it("gives one line per live progress: name, note or « Avancée », link and source ids", async () => {
    const deps = createRecapTestDeps({ codeProjects: await query() });
    const lines = await codeProjectsRecapContributor.collectAchievements(deps, DECEMBER);
    const progress = await buildProgress({ progressOn: "2026-12-05" });
    expect(lines).toHaveLength(2);
    expect(lines.find((line) => line.occurredOn === "2026-12-05")).toEqual({
      domainId: "code",
      occurredOn: "2026-12-05",
      sortInstant: "2026-12-05T12:00:00.000Z",
      title: "Carnet",
      subtitle: "Import des recettes",
      sourceCodeProgressId: progress.id,
      sourceCodeProjectId: PROJECT_ID,
      deepLinkHref: `/projects/${PROJECT_ID}`,
    });
    const plain = lines.find((line) => line.occurredOn === "2026-12-02")!;
    expect(plain.subtitle).toBeUndefined();
    expect(plain.subtitleKey).toBe("recap.code.line");
    // Both days were recorded, without any idea: 027 adds nothing to them.
    for (const added of ["codeIdeasRealized", "codeIdeas", "codeDayRecorded"]) {
      expect(plain).not.toHaveProperty(added);
    }
    // Two lines of one project on two days have two keys.
    expect(new Set(lines.map(recapAchievementKey)).size).toBe(2);
  });

  it("is empty without the port (older wiring) or with the empty port", async () => {
    expect(
      await codeProjectsRecapContributor.collectAchievements(createRecapTestDeps(), DECEMBER),
    ).toEqual([]);
    const empty: CodeProjectsRecapRepository = { listProgressInRange: async () => [] };
    expect(
      await codeProjectsRecapContributor.collectAchievements(
        createRecapTestDeps({ codeProjects: empty }),
        DECEMBER,
      ),
    ).toEqual([]);
  });
});
