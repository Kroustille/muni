import { describe, expect, it } from "vitest";

import {
  CODE_PROJECTS_NAMESPACE,
  CodeProgressError,
  cleanCodeProgressNote,
  codeProgressId,
  codeProgressToWire,
  codeProgressWireSchema,
  mergeCodeProgress,
  validateProgressDay,
  wireToCodeProgress,
} from "@/domain/code-progress";
import { DEVICE_ONE, DEVICE_TWO, PROJECT_ID, buildProgress, stampOn } from "./fixtures";

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof CodeProgressError ? error.code : "other";
  }
  return undefined;
}

describe("codeProgressId", () => {
  it("keeps its fixed namespace", () => {
    expect(CODE_PROJECTS_NAMESPACE).toBe("8b1f3c2a-5d4e-4f60-9a7b-0c0de0200020");
  });

  it("matches the data-model vectors", async () => {
    expect(await codeProgressId(PROJECT_ID, "2026-12-10")).toBe(
      "4afdf899-d925-5c2d-93e5-531248c632af",
    );
    expect(await codeProgressId(PROJECT_ID, "2026-12-09")).toBe(
      "7954dbd8-bfa5-5e58-8a23-188dccb437bb",
    );
  });

  it("gives one id per project and day", async () => {
    expect(await codeProgressId(PROJECT_ID, "2026-12-10")).toBe(
      await codeProgressId(PROJECT_ID, "2026-12-10"),
    );
    expect(await codeProgressId(PROJECT_ID, "2026-12-11")).not.toBe(
      await codeProgressId(PROJECT_ID, "2026-12-10"),
    );
    expect(await codeProgressId("00000000-0000-4000-8000-000000000002", "2026-12-10")).not.toBe(
      await codeProgressId(PROJECT_ID, "2026-12-10"),
    );
  });
});

describe("progress day", () => {
  it("is a real calendar date, never after today", () => {
    expect(validateProgressDay("2026-12-10", "2026-12-10")).toBeNull();
    expect(validateProgressDay("2019-02-01", "2026-12-10")).toBeNull();
    expect(validateProgressDay("2026-12-11", "2026-12-10")).toBe("future_day");
    expect(validateProgressDay("2026-02-30", "2026-12-10")).toBe("invalid_day");
    expect(validateProgressDay("10/12/2026", "2026-12-10")).toBe("invalid_day");
  });
});

describe("progress note", () => {
  it("is trimmed, at most 280 characters, empty meaning none", () => {
    expect(cleanCodeProgressNote("  refonte du login ")).toBe("refonte du login");
    expect(cleanCodeProgressNote("   ")).toBeNull();
    expect(cleanCodeProgressNote(null)).toBeNull();
    expect(cleanCodeProgressNote("x".repeat(280))).toHaveLength(280);
    expect(codeOf(() => cleanCodeProgressNote("x".repeat(281)))).toBe("note_too_long");
  });
});

describe("code progress wire", () => {
  it("round-trips through snake_case", async () => {
    const progress = await buildProgress({
      note: "refonte du login",
      fieldsUpdatedAt: { projectId: "1-0-a", progressOn: "1-0-a", note: "2-0-a" },
    });
    const wire = codeProgressToWire(progress);
    expect(wire).toMatchObject({
      id: "4afdf899-d925-5c2d-93e5-531248c632af",
      project_id: PROJECT_ID,
      progress_on: "2026-12-10",
      note: "refonte du login",
      fields_updated_at: { project_id: "1-0-a", progress_on: "1-0-a", note: "2-0-a" },
      server_updated_at: null,
    });
    expect(codeProgressWireSchema.parse(wire)).toEqual(wire);
    expect(wireToCodeProgress(wire)).toEqual(progress);
  });

  it("rejects a 281-character note, a bad day and a user_id key", async () => {
    const wire = codeProgressToWire(await buildProgress());
    expect(codeProgressWireSchema.safeParse({ ...wire, note: "x".repeat(281) }).success).toBe(
      false,
    );
    expect(codeProgressWireSchema.safeParse({ ...wire, progress_on: "2026-13-01" }).success).toBe(
      false,
    );
    expect(codeProgressWireSchema.safeParse({ ...wire, user_id: DEVICE_ONE }).success).toBe(false);
  });
});

describe("mergeCodeProgress", () => {
  it("keeps a removal and a note made on two devices", async () => {
    const removedHere = codeProgressToWire(
      await buildProgress({
        deletedAt: "2026-12-10T21:00:00.000Z",
        fieldsUpdatedAt: { note: stampOn(DEVICE_ONE, 10), deletedAt: stampOn(DEVICE_ONE, 30) },
      }),
    );
    const notedThere = codeProgressToWire(
      await buildProgress({
        note: "refonte du login",
        fieldsUpdatedAt: { note: stampOn(DEVICE_TWO, 20), deletedAt: stampOn(DEVICE_TWO, 10) },
      }),
    );
    const merged = mergeCodeProgress(removedHere, notedThere);
    expect(merged.deleted_at).toBe("2026-12-10T21:00:00.000Z");
    expect(merged.note).toBe("refonte du login");
    expect(mergeCodeProgress(notedThere, removedHere)).toMatchObject({
      deleted_at: "2026-12-10T21:00:00.000Z",
      note: "refonte du login",
    });
  });

  it("never changes the project or the day", async () => {
    const local = codeProgressToWire(
      await buildProgress({ fieldsUpdatedAt: { projectId: stampOn(DEVICE_ONE, 1) } }),
    );
    const remote = {
      ...local,
      project_id: "00000000-0000-4000-8000-000000000009",
      fields_updated_at: { project_id: stampOn(DEVICE_TWO, 99) },
    };
    expect(mergeCodeProgress(local, remote).project_id).toBe(PROJECT_ID);
  });
});
