import { beforeEach, describe, expect, it } from "vitest";

import { summarizeProjects } from "@/application/code-projects/derived";
import { mergeUndo } from "@/application/direct-edit/direct-edits";
import { dayNoteEdit, projectEdit } from "@/application/direct-edit/project-edits";
import { recoverUnfinishedTexts } from "@/application/direct-edit/recover-unfinished";
import { textFingerprint } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import type { UnfinishedText } from "@/application/ports/unfinished-text-store";
import { CodeProgressError, codeProgressId } from "@/domain/code-progress";
import { CodeProjectError } from "@/domain/code-project";
import { projectDayId, projectDayOf } from "@/domain/project-day";

import { editWorld } from "./fixtures";

/** 028 stage 5 (T2885–T2887): a project's name, its link, and the note of its days. */

const DAY = "2026-12-09";

let world: ReturnType<typeof editWorld>;
let projectId: string;
beforeEach(async () => {
  world = editWorld();
  projectId = (await world.projects.createProject({ name: "Carnet" })).id;
});

const dayOwner = () => ({ kind: "code_progress" as const, id: projectDayId(projectId, DAY) });
const row = async () =>
  world.projectStores.progress.rows.get(await codeProgressId(projectId, DAY)) ?? null;
const note = (words: string | null, recorded = true) =>
  world.edits.apply(dayNoteEdit({ projectId, day: DAY, recorded }, words));
const queued = async () => (await row()) !== null && world.projectStores.progress.queued.size > 0;

/** An idea of the project, realized on the day: it holds the day by itself (024). */
async function ideaOnTheDay() {
  const { id } = await world.items.createItem("idea", "Tri par date", { notes: "Tri par date" });
  await world.items.updateItem(id, { projectId, status: "realized", realizedOn: DAY });
  return id;
}

describe("a project's name and link", () => {
  it("stores what the form stored, stamps the one field, and gives it back", async () => {
    const before = await world.projects.getProject(projectId);
    const renamed = await world.edits.apply(
      projectEdit(projectId, () => ({ name: "  Carnet de recettes " })),
    );
    const after = (await world.projects.getProject(projectId))!;
    expect(after).toMatchObject({ name: "Carnet de recettes", url: null });
    expect(after.fieldsUpdatedAt).toEqual({
      ...before!.fieldsUpdatedAt,
      name: after.fieldsUpdatedAt.name,
    });
    expect(after.fieldsUpdatedAt.name).not.toBe(before!.fieldsUpdatedAt.name);

    const linked = await world.edits.apply(
      projectEdit(projectId, () => ({ url: " https://forge.example/c " })),
    );
    expect((await world.projects.getProject(projectId))!.url).toBe("https://forge.example/c");
    await world.edits.undo(mergeUndo(renamed!.undo, linked!.undo));
    expect(await world.projects.getProject(projectId)).toMatchObject({ name: "Carnet", url: null });
  });

  it("writes nothing when nothing changed, and refuses what the form refused", async () => {
    world.projectStores.projects.queued.clear();
    const same = projectEdit(projectId, () => ({ name: " Carnet ", url: null, links: [] }));
    expect(await world.edits.apply(same)).toBeNull();
    expect(world.projectStores.projects.queued.size).toBe(0);
    for (const patch of [{ name: " " }, { name: "a".repeat(101) }, { url: "javascript:alert(1)" }])
      await expect(world.edits.apply(projectEdit(projectId, () => patch))).rejects.toThrow(
        CodeProjectError,
      );
  });

  it("keeps what a sync wrote between the read and the write", async () => {
    const { projects: store } = world.projectStores;
    const get = store.get;
    store.get = async (id) => {
      const seen = await get(id);
      store.get = get;
      await store.upsert({ ...seen!, url: "https://forge.example/ailleurs" }, { enqueue: false });
      return seen;
    };
    await world.projects.editProject(projectId, () => ({ name: "Muni" }));
    expect(await world.projects.getProject(projectId)).toMatchObject({
      name: "Muni",
      url: "https://forge.example/ailleurs",
    });
  });

  it("is no activity: neither a rename nor its undo moves the project or adds a day", async () => {
    const summary = async () => {
      const [facts] = summarizeProjects(
        await world.projects.listProjects(),
        await world.projectDays.listProgress(),
        "2026-12-22",
      );
      const { project: _project, ...rest } = facts!;
      return rest;
    };
    const before = await summary();
    const renamed = await world.edits.apply(projectEdit(projectId, () => ({ name: "Muni" })));
    expect(await summary()).toEqual(before);
    await world.edits.undo(renamed!.undo);
    expect(await summary()).toEqual(before);
    expect(world.projectStores.progress.rows.size).toBe(0);
  });
});

describe("the note of a day", () => {
  it("has an id that says its project and its day", () => {
    const id = projectDayId(projectId, DAY);
    expect(id).not.toContain(":");
    expect(projectDayOf(id)).toEqual({ projectId, day: DAY });
    expect(projectDayOf(projectId)).toBeNull();
  });

  it("is written on a recorded day, emptied, and undone, its other fields untouched", async () => {
    await world.projectDays.recordProgress(projectId, DAY);
    const before = (await row())!;
    const added = await note("  refonte du login ");
    expect(await row()).toEqual({
      ...before,
      note: "refonte du login",
      fieldsUpdatedAt: { ...before.fieldsUpdatedAt, note: (await row())!.fieldsUpdatedAt.note },
    });
    const removed = await note(null);
    expect(await row()).toMatchObject({ note: null, deletedAt: null });
    await world.edits.undo(removed!.undo);
    expect((await row())!.note).toBe("refonte du login");
    await world.edits.undo(added!.undo);
    expect(await row()).toMatchObject({ note: null, deletedAt: null });
    expect(await note(" ")).toBeNull();
    await expect(note("a".repeat(281))).rejects.toThrow(CodeProgressError);
  });

  it("records a day held only by ideas, and « Annuler » takes that record back", async () => {
    await ideaOnTheDay();
    expect(await note(null, false)).toBeNull();
    expect(await row()).toBeNull();

    const added = await note("tri branché", false);
    expect(await row()).toMatchObject({ note: "tri branché", deletedAt: null, progressOn: DAY });
    expect(await queued()).toBe(true);
    await world.edits.undo(added!.undo);
    expect(await world.projectDays.listProgress(projectId)).toEqual([]);
    expect(await world.projectDays.getDay(projectId, DAY)).toMatchObject({
      deletedAt: null,
      recorded: false,
      note: null,
    });
  });

  it("gives a removed day held by ideas the note it had, when the new one is undone", async () => {
    await world.projectDays.recordProgress(projectId, DAY);
    await note("ancienne");
    await world.projectDays.removeProgress(projectId, DAY);
    await ideaOnTheDay();
    expect(await world.edits.textOf({ owner: dayOwner(), field: "note" })).toEqual({
      state: "live",
      text: "",
    });
    const added = await note("nouvelle", false);
    expect(await row()).toMatchObject({ note: "nouvelle", deletedAt: null });
    await world.edits.undo(added!.undo);
    expect(await row()).toMatchObject({ note: "ancienne", deletedAt: expect.any(String) });
  });

  it("leaves no day when the words saved in the background are taken back", async () => {
    await ideaOnTheDay();
    await note("tri", false);
    await note(null, false);
    expect(await world.projectDays.listProgress(projectId)).toEqual([]);
  });

  it("puts an old note back on a day held by ideas without recording it again", async () => {
    await ideaOnTheDay();
    await world.projectDays.recordProgress(projectId, DAY);
    await note("avant");
    const changed = await note("après");
    await world.projectDays.removeProgress(projectId, DAY);
    await world.edits.undo(changed!.undo);
    expect(await world.projectDays.listProgress(projectId)).toEqual([]);
  });

  it("is gone with its day or its project; « Restaurer » brings them back", async () => {
    await world.projectDays.recordProgress(projectId, DAY);
    await note("avant");
    await world.projectDays.removeProgress(projectId, DAY);
    await expect(note("tapé")).rejects.toThrow(EditTargetGoneError);
    await world.edits.undo([{ kind: "restore", owner: dayOwner() }]);
    await note("tapé");
    expect(await row()).toMatchObject({ note: "tapé", deletedAt: null });

    await world.projects.deleteProject(projectId);
    await expect(note("encore")).rejects.toThrow(EditTargetGoneError);
    await world.edits.undo([{ kind: "restore", owner: dayOwner() }]);
    await note("encore");
    expect((await world.projects.getProject(projectId))!.deletedAt).toBeNull();
    expect((await row())!.note).toBe("encore");
  });

  it("« Retirer ce jour » is undone to the same day, with its note", async () => {
    await world.projectDays.recordProgress(projectId, DAY);
    await note("refonte");
    const plan = await world.edits.remove(dayOwner());
    expect(await world.projectDays.listProgress(projectId)).toEqual([]);
    await world.edits.undo(plan);
    expect(await world.projectDays.listProgress(projectId)).toHaveLength(1);
    expect((await row())!.note).toBe("refonte");
  });

  it("finds the words of a crash again: saved on their day, offered when it is gone", async () => {
    const copy: UnfinishedText = {
      owner: dayOwner(),
      field: "note",
      tab: "t",
      text: "tapé avant la panne",
      from: textFingerprint(""),
      at: 1,
      refused: false,
    };
    const recover = () => {
      const dropped: UnfinishedText[] = [];
      const unfinished = {
        leftovers: async () => [copy],
        drop: (one: UnfinishedText) => void dropped.push(one),
      } as unknown as Parameters<typeof recoverUnfinishedTexts>[0]["unfinished"];
      return recoverUnfinishedTexts({ unfinished, edits: world.edits });
    };
    expect(await recover()).toEqual({ saved: [], offered: [copy] });
    await world.projectDays.recordProgress(projectId, DAY);
    expect((await recover()).saved).toHaveLength(1);
    expect((await row())!.note).toBe("tapé avant la panne");
    await note(null);
    await world.projectDays.removeProgress(projectId, DAY);
    expect(await recover()).toEqual({ saved: [], offered: [copy] });
  });
});
