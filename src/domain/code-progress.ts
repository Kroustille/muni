import { z } from "zod";

import { deterministicUuid } from "@/domain/deterministic-uuid";
import { mergeLwwWire } from "@/domain/fitness/merge-lww";
import {
  calendarDateSchema,
  createSnakeCodec,
  timestampSchema,
} from "@/domain/memories-growth-shared";

/**
 * « Avancé aujourd'hui » (020): one progress per project and calendar day, with an optional note.
 * Its id is derived from the project and the day, so two devices recording the same day offline
 * write the same row and per-field LWW merges them (research R3). The project and the day are its
 * identity and never change; removing is a soft delete, and recording the day again restores it.
 */

/** Fixed namespace for 020 progress ids. Never change it: devices derive the same ids from it. */
export const CODE_PROJECTS_NAMESPACE = "8b1f3c2a-5d4e-4f60-9a7b-0c0de0200020";

export const CODE_PROGRESS_NOTE_MAX = 280;

export function codeProgressId(projectId: string, progressOn: string): Promise<string> {
  return deterministicUuid(CODE_PROJECTS_NAMESPACE, `code_progress:${projectId}:${progressOn}`);
}

export type CodeProgressErrorCode =
  "invalid_day" | "future_day" | "note_too_long" | "project_not_found" | "progress_not_found";

export class CodeProgressError extends Error {
  constructor(readonly code: CodeProgressErrorCode) {
    super(`code progress: ${code}`);
    this.name = "CodeProgressError";
  }
}

export type CodeProgress = {
  id: string;
  projectId: string;
  /** Calendar day `YYYY-MM-DD` (the device's local day of the tap, or the picked day). */
  progressOn: string;
  note: string | null;
  createdAt: string;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

/** "invalid_day" for anything but a real `YYYY-MM-DD`, "future_day" after `today`, else null. */
export function validateProgressDay(
  day: string,
  today: string,
): "invalid_day" | "future_day" | null {
  if (!calendarDateSchema.safeParse(day).success) return "invalid_day";
  return day > today ? "future_day" : null;
}

/** Trimmed note, at most 280 characters; blank means none. */
export function cleanCodeProgressNote(raw: string | null | undefined): string | null {
  const note = raw?.trim() ?? "";
  if (note === "") return null;
  if (note.length > CODE_PROGRESS_NOTE_MAX) throw new CodeProgressError("note_too_long");
  return note;
}

export const codeProgressSchema = z.strictObject({
  id: z.uuid(),
  projectId: z.uuid(),
  progressOn: calendarDateSchema,
  note: z.string().nullable(),
  createdAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
});

/** Wire (and Postgres column) shape; strict, so a `user_id` key is refused. */
export const codeProgressWireSchema = z.strictObject({
  id: z.uuid(),
  project_id: z.uuid(),
  progress_on: calendarDateSchema,
  note: z.string().max(CODE_PROGRESS_NOTE_MAX).nullable(),
  created_at: timestampSchema,
  deleted_at: timestampSchema.nullable(),
  fields_updated_at: z.record(z.string(), z.string()),
  server_updated_at: timestampSchema.nullable().optional(),
});
export type CodeProgressWire = z.infer<typeof codeProgressWireSchema>;

const codec = createSnakeCodec({
  projectId: "project_id",
  progressOn: "progress_on",
  createdAt: "created_at",
  deletedAt: "deleted_at",
});

export function codeProgressToWire(
  progress: CodeProgress,
  serverUpdatedAt: string | null = null,
): CodeProgressWire {
  return codec.toWire(progress, serverUpdatedAt) as CodeProgressWire;
}

export function wireToCodeProgress(wire: CodeProgressWire): CodeProgress {
  return codeProgressSchema.parse(codec.fromWire(wire));
}

/** Only the note and the removal merge; the project and the day are the row's identity. */
const MERGED_FIELDS = ["note", "deleted_at"] as const satisfies readonly (keyof CodeProgressWire)[];

export function mergeCodeProgress(
  local: CodeProgressWire,
  remote: CodeProgressWire,
): CodeProgressWire {
  return mergeLwwWire(local, remote, MERGED_FIELDS);
}
