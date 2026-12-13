import { createFitnessHlc } from "@/application/fitness/hlc";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import type { SouvenirStore, Unsubscribe } from "@/application/ports/memories-growth-repositories";
import { DEFAULT_ACTIVITY_TIMEZONE, toLocalDateKey } from "@/application/shared/activity-days";
import type { BookMood } from "@/domain/item-book";
import { MAX_LINKS, souvenirLinkSchema } from "@/domain/memories-growth-shared";
import { souvenirSchema, type Souvenir, type SouvenirLink } from "@/domain/souvenir";
import { normalizeText } from "@/domain/text";
import { isLinkableTarget, type SouvenirLinkTargets } from "./souvenir-links";

/**
 * Souvenir use cases (015 US1, T1521): capture, edit, soft delete with undo, browse and link.
 * IndexedDB is the source of truth; the composition root wraps the writes so each one
 * schedules a background sync (`onLocalWrite`), never waiting for the network.
 */

const TITLE_MAX = 200;
const BODY_MAX = 10_000;
const PLACE_MAX = 200;
const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type SouvenirErrorCode =
  | "title_required"
  | "title_too_long"
  | "invalid_date"
  | "future_date"
  | "body_too_long"
  | "place_too_long"
  | "too_many_links"
  | "invalid_link"
  | "not_found";

/** Thrown by every souvenir write that cannot be saved; `code` maps to a French message in the UI. */
export class SouvenirError extends Error {
  constructor(readonly code: SouvenirErrorCode) {
    super(`souvenir: ${code}`);
    this.name = "SouvenirError";
  }
}

export type CreateSouvenirInput = {
  /** Required; trimmed, 1–200 characters. */
  title: string;
  /** `YYYY-MM-DD`, defaults to today (see `today()`); never after today. */
  occurredOn?: string;
  body?: string | null;
  mood?: BookMood | null;
  place?: string | null;
  favourite?: boolean;
  /** Deduplicated; at most 10; never a shopping item. */
  links?: SouvenirLink[];
};

/** Fields to change; omitted fields are left as they are. Blank body/place become null. */
export type SouvenirPatch = Partial<CreateSouvenirInput>;

export type SouvenirUseCasesDeps = {
  souvenirs: SouvenirStore;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
  /** Calendar days follow récap (011): Europe/Paris unless told otherwise. */
  timeZone?: string;
  /** When wired, links to shopping items are refused (data-model R3). */
  linkTargets?: Pick<SouvenirLinkTargets, "getItem">;
};

export type SouvenirUseCases = {
  /** Today's calendar day (`YYYY-MM-DD`): the default and the latest allowed `occurredOn`. */
  today(): string;
  /** Live souvenirs, newest first (date, then creation time). */
  listSouvenirs(options?: { favouritesOnly?: boolean }): Promise<Souvenir[]>;
  /** `undefined` when unknown or soft-deleted, unless `includeDeleted` (undo window). */
  getSouvenir(id: string, options?: { includeDeleted?: boolean }): Promise<Souvenir | undefined>;
  createSouvenir(input: CreateSouvenirInput): Promise<Souvenir>;
  updateSouvenir(id: string, patch: SouvenirPatch): Promise<Souvenir>;
  /** Soft delete; pair with `restoreSouvenir` for the undo toast. */
  deleteSouvenir(id: string): Promise<Souvenir>;
  restoreSouvenir(id: string): Promise<Souvenir>;
  /** Adds `link` unless already there (no-op); refuses an 11th link or a shopping item. */
  addSouvenirLink(id: string, link: SouvenirLink): Promise<Souvenir>;
  /** Removes `link` if present (no-op otherwise). */
  removeSouvenirLink(id: string, link: SouvenirLink): Promise<Souvenir>;
  /** Live souvenirs whose links include `target` (« Liés » on an item, workout or plant). */
  listSouvenirsLinkedTo(target: SouvenirLink): Promise<Souvenir[]>;
  /**
   * Live souvenirs whose title or place contains `query` (case and accents ignored), or that
   * link one of `linkedTo` (017: the places whose name matches, now that a place is a link).
   */
  searchSouvenirs(query: string, linkedTo?: readonly SouvenirLink[]): Promise<Souvenir[]>;
  subscribe(listener: () => void): Unsubscribe;
};

/** Calendar day (`YYYY-MM-DD`) of `nowMs` in `timeZone` — the souvenir notion of "today". */
export function souvenirCalendarDay(
  nowMs: number = Date.now(),
  timeZone: string = DEFAULT_ACTIVITY_TIMEZONE,
): string {
  return toLocalDateKey(new Date(nowMs).toISOString(), timeZone)!;
}

/** Newest first: by calendar day, then by creation instant, then by id for a stable order. */
export function compareSouvenirsNewestFirst(a: Souvenir, b: Souvenir): number {
  if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? 1 : -1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

export function sameSouvenirLink(a: SouvenirLink, b: SouvenirLink): boolean {
  return a.kind === b.kind && a.id === b.id;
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
  if (trimmed.length === 0) throw new SouvenirError("title_required");
  if (trimmed.length > TITLE_MAX) throw new SouvenirError("title_too_long");
  return trimmed;
}

function cleanOptionalText(
  value: string | null,
  max: number,
  code: SouvenirErrorCode,
): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length === 0) return null;
  if (trimmed.length > max) throw new SouvenirError(code);
  return trimmed;
}

function cleanDate(value: string, today: string): string {
  if (!isCalendarDate(value)) throw new SouvenirError("invalid_date");
  if (value > today) throw new SouvenirError("future_date");
  return value;
}

function dedupeLinks(links: readonly SouvenirLink[]): SouvenirLink[] {
  const result: SouvenirLink[] = [];
  for (const link of links) {
    const parsed = souvenirLinkSchema.safeParse(link);
    if (!parsed.success) throw new SouvenirError("invalid_link");
    if (!result.some((existing) => sameSouvenirLink(existing, parsed.data))) {
      result.push(parsed.data);
    }
  }
  if (result.length > MAX_LINKS) throw new SouvenirError("too_many_links");
  return result;
}

const sameLinks = (a: readonly SouvenirLink[], b: readonly SouvenirLink[]): boolean =>
  a.length === b.length && a.every((link, index) => sameSouvenirLink(link, b[index]!));

type EditableField = "title" | "occurredOn" | "body" | "mood" | "place" | "favourite" | "links";

export function createSouvenirUseCases(deps: SouvenirUseCasesDeps): SouvenirUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;

  const today = (): string => souvenirCalendarDay(deps.now(), timeZone);

  async function checkLinkTargets(links: readonly SouvenirLink[]): Promise<void> {
    const lookup = deps.linkTargets;
    if (lookup === undefined) return;
    for (const link of links) {
      if (!(await isLinkableTarget(link, lookup))) throw new SouvenirError("invalid_link");
    }
  }

  async function cleanLinks(links: readonly SouvenirLink[]): Promise<SouvenirLink[]> {
    const deduped = dedupeLinks(links);
    await checkLinkTargets(deduped);
    return deduped;
  }

  async function requireLive(id: string): Promise<Souvenir> {
    const current = await deps.souvenirs.get(id);
    if (current === undefined || current.deletedAt !== null) throw new SouvenirError("not_found");
    return current;
  }

  /** Writes only the fields whose value changed, each with a fresh HLC stamp. */
  async function applyChanges(
    current: Souvenir,
    changes: Partial<Pick<Souvenir, EditableField | "deletedAt">>,
  ): Promise<Souvenir> {
    const changed = (Object.keys(changes) as (keyof typeof changes)[]).filter((field) => {
      const next = changes[field];
      const previous = current[field];
      if (field === "links") return !sameLinks(previous as SouvenirLink[], next as SouvenirLink[]);
      return next !== previous;
    });
    if (changed.length === 0) return current;
    const stamp = await hlc.nextFieldStamp();
    const next: Souvenir = {
      ...current,
      ...Object.fromEntries(changed.map((field) => [field, changes[field]])),
      fieldsUpdatedAt: {
        ...current.fieldsUpdatedAt,
        ...Object.fromEntries(changed.map((field) => [field, stamp])),
      },
    };
    return deps.souvenirs.upsert(souvenirSchema.parse(next));
  }

  async function cleanPatch(patch: SouvenirPatch): Promise<Partial<Pick<Souvenir, EditableField>>> {
    const changes: Partial<Pick<Souvenir, EditableField>> = {};
    if (patch.title !== undefined) changes.title = cleanTitle(patch.title);
    if (patch.occurredOn !== undefined) changes.occurredOn = cleanDate(patch.occurredOn, today());
    if (patch.body !== undefined)
      changes.body = cleanOptionalText(patch.body, BODY_MAX, "body_too_long");
    if (patch.place !== undefined) {
      changes.place = cleanOptionalText(patch.place, PLACE_MAX, "place_too_long");
    }
    if (patch.mood !== undefined) changes.mood = patch.mood;
    if (patch.favourite !== undefined) changes.favourite = patch.favourite;
    if (patch.links !== undefined) changes.links = await cleanLinks(patch.links);
    return changes;
  }

  async function listLive(): Promise<Souvenir[]> {
    const rows = await deps.souvenirs.list();
    return rows.filter((row) => row.deletedAt === null).sort(compareSouvenirsNewestFirst);
  }

  return {
    today,

    async listSouvenirs(options = {}) {
      const rows = await listLive();
      return options.favouritesOnly ? rows.filter((row) => row.favourite) : rows;
    },

    async getSouvenir(id, options = {}) {
      const row = await deps.souvenirs.get(id);
      if (row === undefined) return undefined;
      return row.deletedAt === null || options.includeDeleted ? row : undefined;
    },

    async createSouvenir(input) {
      const fields = await cleanPatch({
        ...input,
        title: input.title ?? "",
        occurredOn: input.occurredOn ?? today(),
      });
      const stamp = await hlc.nextFieldStamp();
      const souvenir = souvenirSchema.parse({
        id: deps.idGenerator.newId(),
        title: fields.title,
        occurredOn: fields.occurredOn,
        body: fields.body ?? null,
        mood: fields.mood ?? null,
        place: fields.place ?? null,
        favourite: fields.favourite ?? false,
        links: fields.links ?? [],
        createdAt: new Date(deps.now()).toISOString(),
        deletedAt: null,
        fieldsUpdatedAt: {
          title: stamp,
          occurredOn: stamp,
          body: stamp,
          mood: stamp,
          place: stamp,
          favourite: stamp,
          links: stamp,
        },
      });
      return deps.souvenirs.upsert(souvenir);
    },

    async updateSouvenir(id, patch) {
      const current = await requireLive(id);
      return applyChanges(current, await cleanPatch(patch));
    },

    async deleteSouvenir(id) {
      const current = await deps.souvenirs.get(id);
      if (current === undefined) throw new SouvenirError("not_found");
      if (current.deletedAt !== null) return current;
      return applyChanges(current, { deletedAt: new Date(deps.now()).toISOString() });
    },

    async restoreSouvenir(id) {
      const current = await deps.souvenirs.get(id);
      if (current === undefined) throw new SouvenirError("not_found");
      if (current.deletedAt === null) return current;
      return applyChanges(current, { deletedAt: null });
    },

    async addSouvenirLink(id, link) {
      const current = await requireLive(id);
      if (current.links.some((existing) => sameSouvenirLink(existing, link))) return current;
      return applyChanges(current, { links: await cleanLinks([...current.links, link]) });
    },

    async removeSouvenirLink(id, link) {
      const current = await requireLive(id);
      return applyChanges(current, {
        links: current.links.filter((existing) => !sameSouvenirLink(existing, link)),
      });
    },

    async listSouvenirsLinkedTo(target) {
      const rows = await listLive();
      return rows.filter((row) => row.links.some((link) => sameSouvenirLink(link, target)));
    },

    async searchSouvenirs(query, linkedTo = []) {
      const needle = normalizeText(query.trim());
      if (needle.length === 0) return [];
      const rows = await listLive();
      return rows.filter(
        (row) =>
          normalizeText(row.title).includes(needle) ||
          (row.place !== null && normalizeText(row.place).includes(needle)) ||
          row.links.some((link) => linkedTo.some((target) => sameSouvenirLink(link, target))),
      );
    },

    subscribe: (listener) => deps.souvenirs.subscribe(listener),
  };
}
