import { createFitnessHlc } from "@/application/fitness/hlc";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import type {
  AchievementStore,
  Unsubscribe,
} from "@/application/ports/memories-growth-repositories";
import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";
import { achievementSchema, type Achievement } from "@/domain/achievement";
import { MAX_LINKS, souvenirLinkSchema, type SouvenirLink } from "@/domain/memories-growth-shared";
import { isLinkableTarget, type SouvenirLinkTargets } from "./souvenir-links";
import { sameSouvenirLink, souvenirCalendarDay } from "./souvenir-use-cases";

/**
 * Réalisations (015 US5, FR-022): browse, add a manual one, edit it, delete any (undo), and
 * remember that a celebration was shown. Auto réalisations are created by the evaluator only
 * and stay read-only except for deletion. IndexedDB is the source of truth; the composition
 * root wraps the writes so each one schedules a background sync.
 */

const TITLE_MAX = 200;
const BODY_MAX = 5_000;
const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type AchievementErrorCode =
  | "title_required"
  | "title_too_long"
  | "invalid_date"
  | "future_date"
  | "body_too_long"
  | "too_many_links"
  | "invalid_link"
  | "not_found"
  | "read_only";

/** Thrown by every write that cannot be saved; `code` maps to a French message in the UI. */
export class AchievementError extends Error {
  constructor(readonly code: AchievementErrorCode) {
    super(`achievement: ${code}`);
    this.name = "AchievementError";
  }
}

export type CreateManualAchievementInput = {
  /** Required; trimmed, 1–200 characters. */
  title: string;
  /** `YYYY-MM-DD`, defaults to today; never after today. */
  earnedOn?: string;
  body?: string | null;
  /** Deduplicated; at most 10; never a shopping item. */
  links?: SouvenirLink[];
};

/** Fields to change; omitted fields are left as they are. A blank body becomes null. */
export type ManualAchievementPatch = Partial<CreateManualAchievementInput>;

export type AchievementUseCasesDeps = {
  achievements: AchievementStore;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
  /** Calendar days follow récap (011): Europe/Paris unless told otherwise. */
  timeZone?: string;
  /** When wired, links to shopping items are refused. */
  linkTargets?: Pick<SouvenirLinkTargets, "getItem">;
};

export type AchievementUseCases = {
  /** Today's calendar day: the default and the latest allowed `earnedOn`. */
  today(): string;
  /** Live réalisations, newest first. */
  listAchievements(): Promise<Achievement[]>;
  /** `undefined` when unknown or soft-deleted, unless `includeDeleted` (undo window). */
  getAchievement(
    id: string,
    options?: { includeDeleted?: boolean },
  ): Promise<Achievement | undefined>;
  createManualAchievement(input: CreateManualAchievementInput): Promise<Achievement>;
  /** Manual réalisations only; an auto one is read-only (`read_only`). */
  updateManualAchievement(id: string, patch: ManualAchievementPatch): Promise<Achievement>;
  /** Soft delete, any origin; an auto réalisation deleted is never earned again. */
  deleteAchievement(id: string): Promise<Achievement>;
  restoreAchievement(id: string): Promise<Achievement>;
  /** Its celebration was shown: never again, on any device. Unknown ids are ignored. */
  markCelebrated(id: string): Promise<Achievement | undefined>;
  subscribe(listener: () => void): Unsubscribe;
};

/** Newest first: by day earned, then creation instant, then threshold, then id. */
export function compareAchievementsNewestFirst(a: Achievement, b: Achievement): number {
  if (a.earnedOn !== b.earnedOn) return a.earnedOn < b.earnedOn ? 1 : -1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  if (a.threshold !== b.threshold) return (b.threshold ?? 0) - (a.threshold ?? 0);
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function isCalendarDate(value: string): boolean {
  const match = CALENDAR_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function cleanTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length === 0) throw new AchievementError("title_required");
  if (trimmed.length > TITLE_MAX) throw new AchievementError("title_too_long");
  return trimmed;
}

function cleanBody(body: string | null): string | null {
  const trimmed = body?.trim() ?? "";
  if (trimmed.length === 0) return null;
  if (trimmed.length > BODY_MAX) throw new AchievementError("body_too_long");
  return trimmed;
}

function cleanDate(value: string, today: string): string {
  if (!isCalendarDate(value)) throw new AchievementError("invalid_date");
  if (value > today) throw new AchievementError("future_date");
  return value;
}

function dedupeLinks(links: readonly SouvenirLink[]): SouvenirLink[] {
  const result: SouvenirLink[] = [];
  for (const link of links) {
    const parsed = souvenirLinkSchema.safeParse(link);
    if (!parsed.success) throw new AchievementError("invalid_link");
    if (!result.some((existing) => sameSouvenirLink(existing, parsed.data))) {
      result.push(parsed.data);
    }
  }
  if (result.length > MAX_LINKS) throw new AchievementError("too_many_links");
  return result;
}

const sameLinks = (a: readonly SouvenirLink[], b: readonly SouvenirLink[]): boolean =>
  a.length === b.length && a.every((link, index) => sameSouvenirLink(link, b[index]!));

type EditableField = "title" | "earnedOn" | "body" | "links";
type ChangeableField = EditableField | "deletedAt" | "celebratedAt";

export function createAchievementUseCases(deps: AchievementUseCasesDeps): AchievementUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;
  const today = (): string => souvenirCalendarDay(deps.now(), timeZone);
  const nowIso = (): string => new Date(deps.now()).toISOString();

  async function cleanLinks(links: readonly SouvenirLink[]): Promise<SouvenirLink[]> {
    const deduped = dedupeLinks(links);
    const lookup = deps.linkTargets;
    if (lookup !== undefined) {
      for (const link of deduped) {
        if (!(await isLinkableTarget(link, lookup))) throw new AchievementError("invalid_link");
      }
    }
    return deduped;
  }

  async function cleanPatch(
    patch: ManualAchievementPatch,
  ): Promise<Partial<Pick<Achievement, EditableField>>> {
    const changes: Partial<Pick<Achievement, EditableField>> = {};
    if (patch.title !== undefined) changes.title = cleanTitle(patch.title);
    if (patch.earnedOn !== undefined) changes.earnedOn = cleanDate(patch.earnedOn, today());
    if (patch.body !== undefined) changes.body = cleanBody(patch.body);
    if (patch.links !== undefined) changes.links = await cleanLinks(patch.links);
    return changes;
  }

  async function requireRow(id: string): Promise<Achievement> {
    const current = await deps.achievements.get(id);
    if (current === undefined) throw new AchievementError("not_found");
    return current;
  }

  /** Writes only the fields whose value changed, each with a fresh HLC stamp. */
  async function applyChanges(
    current: Achievement,
    changes: Partial<Pick<Achievement, ChangeableField>>,
  ): Promise<Achievement> {
    const changed = (Object.keys(changes) as (keyof typeof changes)[]).filter((field) => {
      if (field === "links") return !sameLinks(current.links, changes.links!);
      return changes[field] !== current[field];
    });
    if (changed.length === 0) return current;
    const stamp = await hlc.nextFieldStamp();
    const next: Achievement = {
      ...current,
      ...Object.fromEntries(changed.map((field) => [field, changes[field]])),
      fieldsUpdatedAt: {
        ...current.fieldsUpdatedAt,
        ...Object.fromEntries(changed.map((field) => [field, stamp])),
      },
    };
    return deps.achievements.upsert(achievementSchema.parse(next));
  }

  return {
    today,

    async listAchievements() {
      const rows = await deps.achievements.list();
      return rows.filter((row) => row.deletedAt === null).sort(compareAchievementsNewestFirst);
    },

    async getAchievement(id, options = {}) {
      const row = await deps.achievements.get(id);
      if (row === undefined) return undefined;
      return row.deletedAt === null || options.includeDeleted ? row : undefined;
    },

    async createManualAchievement(input) {
      const fields = await cleanPatch({ ...input, earnedOn: input.earnedOn ?? today() });
      const stamp = await hlc.nextFieldStamp();
      const row = achievementSchema.parse({
        id: deps.idGenerator.newId(),
        origin: "manual",
        ruleId: null,
        ruleVersion: null,
        threshold: null,
        title: fields.title,
        earnedOn: fields.earnedOn,
        body: fields.body ?? null,
        links: fields.links ?? [],
        celebratedAt: null,
        createdAt: nowIso(),
        deletedAt: null,
        fieldsUpdatedAt: { title: stamp, earnedOn: stamp, body: stamp, links: stamp },
      });
      return deps.achievements.upsert(row);
    },

    async updateManualAchievement(id, patch) {
      const current = await requireRow(id);
      if (current.deletedAt !== null) throw new AchievementError("not_found");
      if (current.origin !== "manual") throw new AchievementError("read_only");
      return applyChanges(current, await cleanPatch(patch));
    },

    async deleteAchievement(id) {
      const current = await requireRow(id);
      if (current.deletedAt !== null) return current;
      return applyChanges(current, { deletedAt: nowIso() });
    },

    async restoreAchievement(id) {
      const current = await requireRow(id);
      if (current.deletedAt === null) return current;
      return applyChanges(current, { deletedAt: null });
    },

    async markCelebrated(id) {
      const current = await deps.achievements.get(id);
      if (current === undefined || current.celebratedAt !== null) return current;
      return applyChanges(current, { celebratedAt: nowIso() });
    },

    subscribe: (listener) => deps.achievements.subscribe(listener),
  };
}
