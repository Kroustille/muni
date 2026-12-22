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
import { openPull, pullCursor, readPage } from "./pull-cursor";
import { createServerClock } from "./server-clock";
import { SyncAuthError, SyncValidationError, type RowError } from "./sync-service";
import { resolveRow, validateRows } from "./synced-rows";

/**
 * Server side of `/api/sync/code-projects/*` (020, contracts/code-projects-sync-api.md). Every row
 * is checked before anything is written: one bad row rejects the batch (422) and writes nothing.
 */
export type CodeProjectsSyncService = {
  push(userId: string, body: CodeProjectsPayload): Promise<CodeProjectsPayload>;
  pull(userId: string, since: string | null, limit: number): Promise<CodeProjectsPullResult>;
};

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

export function createCodeProjectsSyncService(deps: {
  repository: CodeProjectsServerRepository;
  now?: () => Date;
}): CodeProjectsSyncService {
  const now = deps.now ?? (() => new Date());
  const clock = createServerClock(now);

  return {
    async push(userId, body) {
      if (!userId) throw new SyncAuthError();
      const { projects, progress } = validatePushCodeProjects(body);
      await checkProgressRows(progress, now());

      const saved = await deps.repository.transaction(userId, async (tx) => {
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
            clock.nextStamp,
          );
          savedProjects.push(await tx.upsertProject(userId, resolved));
        }
        const savedProgress: CodeProgressWire[] = [];
        for (const row of progress) {
          const resolved = resolveRow(
            row,
            existingProgress.get(row.id),
            mergeCodeProgress,
            clock.nextStamp,
          );
          savedProgress.push(await tx.upsertProgress(userId, resolved));
        }
        return { projects: savedProjects, progress: savedProgress };
      });
      await clock.catchUp();
      return saved;
    },

    async pull(userId, since, limit) {
      if (!userId) throw new SyncAuthError();
      const sinceDate = since === null ? null : new Date(since);
      const horizon = await openPull(deps.repository, userId, clock);
      const [projects, progress] = await Promise.all([
        readPage(limit, (size) => deps.repository.pullProjectsSince(userId, sinceDate, size)),
        readPage(limit, (size) => deps.repository.pullProgressSince(userId, sinceDate, size)),
      ]);
      return {
        projects: projects.rows,
        progress: progress.rows,
        ...pullCursor([projects, progress], since, horizon),
      };
    },
  };
}
