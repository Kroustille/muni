import { describe, expect, it } from "vitest";

import {
  CodeProjectError,
  cleanCodeProjectLinks,
  cleanCodeProjectName,
  cleanCodeProjectUrl,
  codeProjectToWire,
  codeProjectWireSchema,
  mergeCodeProject,
  validateCodeProject,
  wireToCodeProject,
} from "@/domain/code-project";
import {
  DEVICE_ONE,
  DEVICE_TWO,
  ITEM_ID,
  buildProject,
  projectWithLink,
  stampOn,
} from "./fixtures";

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof CodeProjectError ? error.code : "other";
  }
  return undefined;
}

const itemLink = (n: number) => ({
  kind: "item" as const,
  id: `a7d10000-0000-4000-8000-${String(n).padStart(12, "0")}`,
});

describe("code project name", () => {
  it("is trimmed and holds 1 to 100 characters", () => {
    expect(cleanCodeProjectName("  Carnet de recettes  ")).toBe("Carnet de recettes");
    expect(cleanCodeProjectName("x".repeat(100))).toHaveLength(100);
    expect(codeOf(() => cleanCodeProjectName("   "))).toBe("name_required");
    expect(codeOf(() => cleanCodeProjectName("x".repeat(101)))).toBe("name_too_long");
  });
});

describe("code project link (url)", () => {
  it("accepts http and https, trimmed", () => {
    expect(cleanCodeProjectUrl(" https://forge.example/someone/carnet ")).toBe(
      "https://forge.example/someone/carnet",
    );
    expect(cleanCodeProjectUrl("http://intranet.local/budget")).toBe(
      "http://intranet.local/budget",
    );
  });

  it("reads an empty value as no link", () => {
    expect(cleanCodeProjectUrl("")).toBeNull();
    expect(cleanCodeProjectUrl("   ")).toBeNull();
    expect(cleanCodeProjectUrl(null)).toBeNull();
    expect(cleanCodeProjectUrl(undefined)).toBeNull();
  });

  it("rejects other schemes and bare hosts", () => {
    expect(codeOf(() => cleanCodeProjectUrl("javascript:alert(1)"))).toBe("url_invalid");
    expect(codeOf(() => cleanCodeProjectUrl("forge.example/x"))).toBe("url_invalid");
    expect(codeOf(() => cleanCodeProjectUrl("ftp://forge.example/x"))).toBe("url_invalid");
    expect(codeOf(() => cleanCodeProjectUrl("https://"))).toBe("url_invalid");
  });

  it("holds at most 2 048 characters", () => {
    const base = "https://forge.example/";
    expect(cleanCodeProjectUrl(base + "a".repeat(2048 - base.length))).toHaveLength(2048);
    expect(codeOf(() => cleanCodeProjectUrl(base + "a".repeat(2049 - base.length)))).toBe(
      "url_too_long",
    );
  });
});

describe("code project links", () => {
  it("keeps up to 20 unique item links", () => {
    const links = Array.from({ length: 20 }, (_, n) => itemLink(n));
    expect(cleanCodeProjectLinks(links)).toEqual(links);
  });

  it("drops duplicates and refuses a 21st link", () => {
    expect(cleanCodeProjectLinks([itemLink(1), itemLink(1)])).toEqual([itemLink(1)]);
    const tooMany = Array.from({ length: 21 }, (_, n) => itemLink(n));
    expect(codeOf(() => cleanCodeProjectLinks(tooMany))).toBe("too_many_links");
  });

  it("refuses unknown kinds and non-uuid ids", () => {
    expect(codeOf(() => cleanCodeProjectLinks([{ kind: "souvenir", id: ITEM_ID } as never]))).toBe(
      "invalid_link",
    );
    expect(codeOf(() => cleanCodeProjectLinks([{ kind: "item", id: "nope" }]))).toBe(
      "invalid_link",
    );
  });
});

describe("validateCodeProject", () => {
  it("accepts a valid project and names the first broken rule", () => {
    expect(validateCodeProject(projectWithLink())).toBeNull();
    expect(validateCodeProject(buildProject({ name: " " }))).toBe("name_required");
    expect(validateCodeProject(buildProject({ url: "javascript:alert(1)" }))).toBe("url_invalid");
    expect(validateCodeProject(buildProject({ url: " https://forge.example/x" }))).toBe(
      "url_invalid",
    );
    expect(validateCodeProject(buildProject({ links: [itemLink(1), itemLink(1)] }))).toBe(
      "duplicate_link",
    );
  });
});

describe("code project wire", () => {
  it("round-trips through snake_case", () => {
    const project = projectWithLink({
      links: [itemLink(1)],
      archivedAt: "2026-12-01T09:00:00.000Z",
      fieldsUpdatedAt: { name: "1-0-a", archivedAt: "2-0-a" },
    });
    const wire = codeProjectToWire(project, "2026-12-01T09:00:01.000Z");
    expect(wire).toMatchObject({
      archived_at: "2026-12-01T09:00:00.000Z",
      created_at: project.createdAt,
      deleted_at: null,
      fields_updated_at: { name: "1-0-a", archived_at: "2-0-a" },
      server_updated_at: "2026-12-01T09:00:01.000Z",
    });
    expect(codeProjectWireSchema.parse(wire)).toEqual(wire);
    expect(wireToCodeProject(wire)).toEqual(project);
  });

  it("rejects a bad url, too many links, duplicates and a user_id key", () => {
    const wire = codeProjectToWire(buildProject());
    expect(codeProjectWireSchema.safeParse({ ...wire, url: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(
      codeProjectWireSchema.safeParse({
        ...wire,
        links: Array.from({ length: 21 }, (_, n) => itemLink(n)),
      }).success,
    ).toBe(false);
    const duplicate = codeProjectWireSchema.safeParse({
      ...wire,
      links: [itemLink(1), itemLink(1)],
    });
    expect(duplicate.success).toBe(false);
    expect(duplicate.error?.issues[0]?.message).toBe("duplicate link");
    expect(codeProjectWireSchema.safeParse({ ...wire, user_id: DEVICE_ONE }).success).toBe(false);
    expect(codeProjectWireSchema.safeParse({ ...wire, name: "x".repeat(101) }).success).toBe(false);
  });
});

describe("mergeCodeProject", () => {
  it("keeps the later stamp of each field", () => {
    const local = codeProjectToWire(
      buildProject({
        name: "Carnet",
        url: "https://forge.example/a",
        archivedAt: null,
        fieldsUpdatedAt: {
          name: stampOn(DEVICE_ONE, 20),
          url: stampOn(DEVICE_ONE, 10),
          links: stampOn(DEVICE_ONE, 10),
          archivedAt: stampOn(DEVICE_ONE, 10),
          deletedAt: stampOn(DEVICE_ONE, 30),
        },
      }),
    );
    const remote = codeProjectToWire(
      buildProject({
        name: "Carnet de recettes",
        url: "https://forge.example/b",
        links: [itemLink(3)],
        archivedAt: "2026-12-02T10:00:00.000Z",
        deletedAt: "2026-12-02T10:00:00.000Z",
        fieldsUpdatedAt: {
          name: stampOn(DEVICE_TWO, 10),
          url: stampOn(DEVICE_TWO, 20),
          links: stampOn(DEVICE_TWO, 20),
          archivedAt: stampOn(DEVICE_TWO, 20),
          deletedAt: stampOn(DEVICE_TWO, 20),
        },
      }),
    );
    const merged = mergeCodeProject(local, remote);
    expect(merged.name).toBe("Carnet");
    expect(merged.url).toBe("https://forge.example/b");
    expect(merged.links).toEqual([itemLink(3)]);
    expect(merged.archived_at).toBe("2026-12-02T10:00:00.000Z");
    expect(merged.deleted_at).toBeNull();
  });
});
