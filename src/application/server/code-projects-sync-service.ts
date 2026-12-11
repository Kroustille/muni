import type {
  CodeProjectsPayload,
  CodeProjectsPullResult,
  CodeProjectsServerRepository,
} from "@/application/ports/code-projects-repositories";
import {
  codeProjectWireSchema,
  mergeCodeProject,
  type CodeProjectWire,
} from "@/domain/code-project";
import {
  codeProgressId,
  codeProgressWireSchema,
  mergeCodeProgress,
  type CodeProgressWire,
} from "@/domain/code-progress";
import { pullCursor } from "./pull-cursor";
import { SyncAuthError, SyncValidationError, type RowError } from "./sync-service";

/**
 * Server side of `/api/sync/code-projects/*` (020, contracts/code-projects-sync-api.md). Every row
 * is checked before anything is written: one bad row rejects the batch (422) and writes nothing.
 */
export type CodeProjectsSyncService = {
  push(userId: string, body: CodeProjectsPayload): Promise<CodeProjectsPayload>;
  pull(userId: string, since: string | null, limit: number): Promise<CodeProjectsPullResult>;
};

type SafeParser<T> = {
  safeParse(
    value: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
};

function validateRows<T>(rows: unknown[], label: string, schema: SafeParser<T>): T[] {
  const errors: RowError[] = [];
  const valid: T[] = [];
  rows.forEach((row, index) => {
    if (row === null || typeof row !== "object") {
      errors.push({ index, message: `invalid ${label}` });
      return;
    }
    const record = row as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : undefined;
    if (Object.prototype.hasOwnProperty.call(record, "user_id")) {
      errors.push({ index, id, message: "user_id must not be present" });
      return;
    }
    const parsed = schema.safeParse(row);
    if (!parsed.success) {
      const message = parsed.error.issues.map((issue) => issue.message).join("; ");
      errors.push({ index, id, message: message || `invalid ${label}` });
      return;
    }
    valid.push(parsed.data);
  });
  if (errors.length > 0) throw new SyncValidationError(errors);
  return valid;
}

/** Shape checks of a push body (synchronous; the route runs them before the service). */
export function validatePushCodeProjects(body: {
  projects?: unknown[];
  progress?: unknown[];
}): CodeProjectsPayload {
  return {
    projects: validateRows(body.projects ?? [], "project", codeProjectWireSchema),
    progress: validateRows(body.progress ?? [], "progress", codeProgressWireSchema),
  };
}

const DAY_MS = 86_400_000;

/** The latest day a device may record: the server's UTC date + 1 (any zone up to UTC+14). */
function latestAcceptedDay(now: Date): string {
  return new Date(now.getTime() + DAY_MS).toISOString().slice(0, 10);
}

async function checkProgressRows(rows: CodeProgressWire[], now: Date): Promise<void> {
  const latest = latestAcceptedDay(now);
  const errors: RowError[] = [];
  for (const [index, row] of rows.entries()) {
    if (row.id !== (await codeProgressId(row.project_id, row.progress_on))) {
      errors.push({ index, id: row.id, message: "id does not match project and day" });
    } else if (row.progress_on > latest) {
      errors.push({ index, id: row.id, message: "progress_on is in the future" });
    }
  }
  if (errors.length > 0) throw new SyncValidationError(errors);
}

function withoutServerStamp<W extends { server_updated_at?: string | null }>(row: W) {
  const { server_updated_at: _stamp, ...rest } = row;
  void _stamp;
  return JSON.stringify(rest);
}

/**
 * The row to store: the incoming one when new, the stored one when nothing changed (it keeps its
 * stamp, so pulls do not resend it), else the per-field merge with a fresh stamp.
 */
function resolveRow<W extends { server_updated_at?: string | null }>(
  incoming: W,
  existing: W | undefined,
  merge: (local: W, remote: W) => W,
  stamp: () => string,
): W {
  if (existing === undefined) return { ...incoming, server_updated_at: stamp() };
  if (withoutServerStamp(incoming) === withoutServerStamp(existing)) return existing;
  return { ...merge(incoming, existing), server_updated_at: stamp() };
}

export function createCodeProjectsSyncService(deps: {
  repository: CodeProjectsServerRepository;
  now?: () => Date;
}): CodeProjectsSyncService {
  const now = deps.now ?? (() => new Date());
  // Strictly increasing stamps: rows of one batch never share a pull cursor value, so a page
  // boundary can never fall between two rows stamped alike (the cursor compares with `>`).
  let lastStampMs = 0;
  const nextStamp = (): string => {
    lastStampMs = Math.max(now().getTime(), lastStampMs + 1);
    return new Date(lastStampMs).toISOString();
  };

  return {
    async push(userId, body) {
      if (!userId) throw new SyncAuthError();
      const { projects, progress } = validatePushCodeProjects(body);
      await checkProgressRows(progress, now());

      return deps.repository.transaction(async (tx) => {
        const batchProjectIds = new Set(projects.map((row) => row.id));
        const referenced = [...new Set(progress.map((row) => row.project_id))];
        const stored = await tx.existingProjectIds(
          userId,
          referenced.filter((id) => !batchProjectIds.has(id)),
        );
        const existingProgress = new Map(
          (
            await tx.findProgress(
              userId,
              progress.map((row) => row.id),
            )
          ).map((row) => [row.id, row]),
        );
        const errors: RowError[] = [];
        progress.forEach((row, index) => {
          if (!batchProjectIds.has(row.project_id) && !stored.has(row.project_id)) {
            errors.push({ index, id: row.id, message: "project_id not found" });
            return;
          }
          const existing = existingProgress.get(row.id);
          if (
            existing !== undefined &&
            (existing.project_id !== row.project_id || existing.progress_on !== row.progress_on)
          ) {
            errors.push({ index, id: row.id, message: "progress identity is immutable" });
          }
        });
        if (errors.length > 0) throw new SyncValidationError(errors);

        const existingProjects = new Map(
          (await tx.findProjects(userId, [...batchProjectIds])).map((row) => [row.id, row]),
        );
        // Projects first: a batch may create a project and its first progress together.
        const savedProjects: CodeProjectWire[] = [];
        for (const row of projects) {
          const resolved = resolveRow(
            row,
            existingProjects.get(row.id),
            mergeCodeProject,
            nextStamp,
          );
          savedProjects.push(await tx.upsertProject(userId, resolved));
        }
        const savedProgress: CodeProgressWire[] = [];
        for (const row of progress) {
          const resolved = resolveRow(
            row,
            existingProgress.get(row.id),
            mergeCodeProgress,
            nextStamp,
          );
          savedProgress.push(await tx.upsertProgress(userId, resolved));
        }
        return { projects: savedProjects, progress: savedProgress };
      });
    },

    async pull(userId, since, limit) {
      if (!userId) throw new SyncAuthError();
      const sinceDate = since === null ? null : new Date(since);
      const [projects, progress] = await Promise.all([
        deps.repository.pullProjectsSince(userId, sinceDate, limit),
        deps.repository.pullProgressSince(userId, sinceDate, limit),
      ]);
      return { projects, progress, ...pullCursor([projects, progress], limit, since) };
    },
  };
}
