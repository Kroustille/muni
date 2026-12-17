import { describe, expect, it } from "vitest";

import { detailBackTarget } from "@/components/items/detail-back-target";
import { libraryEntryForItemType } from "@/components/nav-config";
import { newItem } from "@/domain/item";
import { t } from "@/i18n";

import {
  ARCHIVED_PROJECT_ID,
  DELETED_PROJECT_ID,
  LIVE_PROJECT_ID,
  buildProjectIdea,
} from "./fixtures";

/** 024 follow-up: a project idea's read view goes back to its project, not to « Idées ». */

const entry = (type: "idea" | "book") => {
  const list = libraryEntryForItemType(type);
  return { href: list.href, label: t(list.labelKey) };
};
const IDEAS = entry("idea");
const resolved = (project: { id: string; name: string } | null) => ({ project, resolved: true });

describe("detailBackTarget", () => {
  it("goes back to the project, named, for an idea of a live project", () => {
    const idea = buildProjectIdea({ projectId: LIVE_PROJECT_ID });
    expect(detailBackTarget(idea, resolved({ id: LIVE_PROJECT_ID, name: "Muni" }))).toEqual({
      href: `/projects/${LIVE_PROJECT_ID}`,
      label: "Muni",
    });
  });

  it("an archived project still counts: its page shows its ideas", () => {
    const idea = buildProjectIdea({ projectId: ARCHIVED_PROJECT_ID, status: "realized" });
    expect(
      detailBackTarget(idea, resolved({ id: ARCHIVED_PROJECT_ID, name: "Vieux site" })),
    ).toEqual({ href: `/projects/${ARCHIVED_PROJECT_ID}`, label: "Vieux site" });
  });

  it("a free idea goes back to « Idées », even before any lookup", () => {
    const idea = buildProjectIdea();
    expect(detailBackTarget(idea, { project: null, resolved: false })).toEqual(IDEAS);
    expect(detailBackTarget(idea, resolved(null))).toEqual(IDEAS);
  });

  it("an orphan (project deleted or never seen here) goes back to « Idées »", () => {
    const idea = buildProjectIdea({ projectId: DELETED_PROJECT_ID });
    expect(detailBackTarget(idea, resolved(null))).toEqual(IDEAS);
  });

  it("waits for the lookup rather than flash the wrong link", () => {
    const idea = buildProjectIdea({ projectId: LIVE_PROJECT_ID });
    expect(detailBackTarget(idea, { project: null, resolved: false })).toBeNull();
  });

  it("ignores a stale lookup of another project (just moved)", () => {
    const idea = buildProjectIdea({ projectId: LIVE_PROJECT_ID });
    expect(detailBackTarget(idea, resolved({ id: ARCHIVED_PROJECT_ID, name: "Vieux" }))).toBe(null);
  });

  it("any other item goes back to its own list", () => {
    const book = newItem({
      id: "00000024-0000-4000-8000-0000000000b1",
      type: "book",
      title: "Dune",
      createdAt: "2026-12-01T12:00:00.000Z",
    });
    expect(detailBackTarget(book, { project: null, resolved: false })).toEqual(entry("book"));
  });
});
