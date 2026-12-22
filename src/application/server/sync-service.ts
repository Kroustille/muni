import { merge } from "@/domain/merge";
import { itemWireSchema, type ItemWire } from "@/domain/item";
import { finishDateIsAfter, latestServerFinishDate } from "@/domain/item-finish";
import type { ServerItemRepository } from "@/application/ports/server-item-repository";
import type { ServerCookbookRepository } from "@/application/ports/cookbook-repository";
import { assertRecipeCookbookRefs } from "./cookbook-sync-service";
import { openPull, pullCursor, readPage } from "./pull-cursor";
import { createServerClock } from "./server-clock";

export type RowError = { id?: string; index?: number; message: string };

export class SyncValidationError extends Error {
  constructor(readonly rowErrors: RowError[]) {
    super("validation");
    this.name = "SyncValidationError";
  }
}

export class SyncAuthError extends Error {
  constructor() {
    super("unauthenticated");
    this.name = "SyncAuthError";
  }
}

export type SyncService = {
  push(userId: string, items: ItemWire[]): Promise<ItemWire[]>;
  pull(
    userId: string,
    since: string | null,
    limit: number,
  ): Promise<{ items: ItemWire[]; cursor: string }>;
};

type SyncServiceDeps = {
  repository: ServerItemRepository;
  cookbooks?: ServerCookbookRepository;
  now?: () => Date;
};

function assertUserId(userId: string): void {
  if (!userId) {
    throw new SyncAuthError();
  }
}

function formatZodIssues(error: { issues: { message: string }[] }): string {
  const messages = error.issues.map((issue) => issue.message).filter(Boolean);
  return messages.length > 0 ? messages.join("; ") : "validation failed";
}

/**
 * A book's finish day and an idea's realization day (024) may not be after tomorrow in UTC
 * (item-finish.ts): a device in any zone up to UTC+14 still passes.
 */
function finishDateIssue(wire: ItemWire, now: Date): string | null {
  const latest = latestServerFinishDate(now);
  for (const field of ["finished_on", "realized_on"] as const) {
    const day = wire[field];
    if (day != null && finishDateIsAfter(day, latest)) return `${field} must not be in the future`;
  }
  return null;
}

export function validatePushItems(items: unknown[], now: Date = new Date()): ItemWire[] {
  const rowErrors: RowError[] = [];
  const validated: ItemWire[] = [];

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item === null || typeof item !== "object") {
      rowErrors.push({ index, message: "invalid item" });
      continue;
    }
    const record = item as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : undefined;
    if (Object.prototype.hasOwnProperty.call(record, "user_id")) {
      rowErrors.push({
        index,
        id,
        message: "user_id must not be present",
      });
      continue;
    }
    const parsed = itemWireSchema.safeParse(item);
    if (!parsed.success) {
      rowErrors.push({
        index,
        id,
        message: formatZodIssues(parsed.error),
      });
      continue;
    }
    const finishIssue = finishDateIssue(parsed.data, now);
    if (finishIssue !== null) {
      rowErrors.push({ index, id, message: finishIssue });
      continue;
    }
    validated.push(parsed.data);
  }

  if (rowErrors.length > 0) {
    throw new SyncValidationError(rowErrors);
  }
  return validated;
}

export function createSyncService(deps: SyncServiceDeps): SyncService {
  const now = deps.now ?? (() => new Date());
  const clock = createServerClock(now);
  const { repository, cookbooks } = deps;

  return {
    async push(userId, items) {
      assertUserId(userId);
      const validated = validatePushItems(items, now());

      if (cookbooks !== undefined) {
        await assertRecipeCookbookRefs(userId, validated, cookbooks);
      }

      const saved = await repository.transaction(userId, async (repo) => {
        const results: ItemWire[] = [];
        for (const incoming of validated) {
          const locked = await repo.findByIds(userId, [incoming.id]);
          const existing = locked[0];

          let merged: ItemWire;
          if (!existing) {
            merged = {
              ...incoming,
              server_updated_at: clock.nextStamp(),
            };
          } else if (JSON.stringify(incoming) === JSON.stringify(existing)) {
            merged = existing;
          } else {
            merged = {
              ...merge(incoming, existing),
              server_updated_at: clock.nextStamp(),
            };
          }

          await repo.upsert(userId, [merged]);
          results.push(merged);
        }
        return results;
      });
      await clock.catchUp();
      return saved;
    },

    async pull(userId, since, limit) {
      assertUserId(userId);
      const horizon = await openPull(repository, userId, clock);
      const page = await readPage(limit, (size) => repository.listSince(userId, since, size));
      return { items: page.rows, cursor: pullCursor([page], since, horizon).cursor };
    },
  };
}
