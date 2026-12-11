import { describe, expect, it } from "vitest";

import { createLinkSearch } from "@/application/links/link-search";
import {
  LINKED_KINDS,
  codeProjectEdgeSource,
  codeProjectLinkEdges,
  codeProjectSummary,
  createLinkView,
  souvenirEdgeSource,
  type LinkResolver,
} from "@/application/links/link-view";
import { toSouvenirLink } from "@/application/links/souvenir-link-actions";
import { resolveSouvenirLinks } from "@/application/memories-growth/souvenir-links";
import { achievementSchema } from "@/domain/achievement";
import { souvenirLinkKinds } from "@/domain/memories-growth-shared";
import { souvenirSchema } from "@/domain/souvenir";
import { buildAchievement, buildSouvenir } from "../memories-growth/fixtures";
import {
  ITEM_ID,
  OTHER_PROJECT_ID,
  PROJECT_ID,
  archivedProject,
  buildProject,
  deletedProject,
} from "./fixtures";

const SOUVENIR_ID = "5a000000-0000-4000-8000-000000000001";
const projectLink = { kind: "code_project" as const, id: PROJECT_ID };

function memoryStore<T extends { id: string; deletedAt: string | null }>(rows: T[]) {
  return {
    list: async () => rows.filter((row) => row.deletedAt === null),
    get: async (id: string) => rows.find((row) => row.id === id),
    subscribe: () => () => undefined,
  };
}

describe("code_project links (020 FR-029–FR-031)", () => {
  it("is a link kind of souvenirs and réalisations", () => {
    expect(souvenirLinkKinds).toContain("code_project");
    expect(() =>
      souvenirSchema.parse(buildSouvenir({ id: SOUVENIR_ID, links: [projectLink] })),
    ).not.toThrow();
    expect(() => achievementSchema.parse(buildAchievement({ links: [projectLink] }))).not.toThrow();
    expect(toSouvenirLink({ kind: "code_project", id: PROJECT_ID })).toEqual(projectLink);
  });

  it("projects own their item links; Liés reads them in both directions, after plants", async () => {
    expect(LINKED_KINDS.indexOf("code_project")).toBe(LINKED_KINDS.indexOf("plant") + 1);
    const projects = [
      buildProject({ links: [{ kind: "item", id: ITEM_ID }] }),
      deletedProject({ id: OTHER_PROJECT_ID, links: [{ kind: "item", id: ITEM_ID }] }),
    ];
    expect(codeProjectLinkEdges(projects)).toEqual([
      { from: { kind: "code_project", id: PROJECT_ID }, to: { kind: "item", id: ITEM_ID } },
    ]);

    const project: LinkResolver = async (id) =>
      id === PROJECT_ID
        ? codeProjectSummary(buildProject({ name: "Carnet" }), "2026-12-09")
        : undefined;
    const view = createLinkView({
      sources: [
        codeProjectEdgeSource(memoryStore(projects)),
        souvenirEdgeSource(
          memoryStore([
            buildSouvenir({ id: SOUVENIR_ID, title: "Hackathon", links: [projectLink] }),
          ]),
        ),
      ],
      resolvers: {
        code_project: project,
        item: async () => ({ title: "Clean Code", date: null, excerpt: null, itemType: "book" }),
        souvenir: async () => ({ title: "Hackathon", date: null, excerpt: null, itemType: null }),
      },
    });
    const fromItem = await view.linkedTo({ kind: "item", id: ITEM_ID });
    expect(fromItem).toEqual([
      {
        kind: "code_project",
        entries: [
          {
            ref: { kind: "code_project", id: PROJECT_ID },
            direction: "incoming",
            summary: { title: "Carnet", date: "2026-12-09", excerpt: null, itemType: null },
          },
        ],
      },
    ]);
    const fromProject = await view.linkedTo({ kind: "code_project", id: PROJECT_ID });
    expect(fromProject.map((group) => group.kind)).toEqual(["souvenir", "item"]);
  });

  it("shows a deleted project as « Élément supprimé » in a souvenir's links", async () => {
    const view = createLinkView({
      sources: [
        souvenirEdgeSource(memoryStore([buildSouvenir({ id: SOUVENIR_ID, links: [projectLink] })])),
      ],
      resolvers: { code_project: async () => undefined },
    });
    const [group] = await view.linkedTo({ kind: "souvenir", id: SOUVENIR_ID });
    expect(group?.entries[0]?.summary).toBeNull();

    const resolved = await resolveSouvenirLinks([projectLink], {
      getItem: async () => undefined,
      getCodeProject: async () => deletedProject(),
    });
    expect(resolved).toEqual([{ link: projectLink, state: "missing" }]);
    const present = await resolveSouvenirLinks([projectLink], {
      getItem: async () => undefined,
      getCodeProject: async () => buildProject({ name: "Carnet" }),
    });
    expect(present).toEqual([
      { link: projectLink, state: "present", title: "Carnet", targetType: "code_project" },
    ]);
  });

  it("the LinkPicker finds projects by name, ignoring case and accents, archived ones marked", async () => {
    const search = createLinkSearch({
      codeProjects: {
        list: async () => [
          { project: buildProject({ name: "Générateur de thèmes" }), lastProgressOn: "2026-12-01" },
          {
            project: archivedProject({ id: OTHER_PROJECT_ID, name: "Thème sombre" }),
            lastProgressOn: null,
          },
        ],
      },
    });
    const found = await search.search("THEME", ["code_project"]);
    expect(found.map((candidate) => [candidate.summary.title, candidate.summary.archived])).toEqual(
      [
        ["Générateur de thèmes", undefined],
        ["Thème sombre", true],
      ],
    );
    expect(await search.search("theme", ["item"])).toEqual([]);
  });
});
