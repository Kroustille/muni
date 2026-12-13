import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { Item, ItemType } from "@/domain/item";
import type { Plant } from "@/domain/plant";
import type { Souvenir } from "@/domain/souvenir";
import type { CodeProject } from "@/domain/code-project";
import type { SouvenirStore, Unsubscribe } from "@/application/ports/memories-growth-repositories";

/**
 * « Liés » (016 FR-035): typed links shown in both directions. 015 stores links on the souvenir
 * (souvenir → item | fitness_workout | plant); 017 adds people and places with its own edge
 * source. The projection only knows edges, resolvers and a display order, so a new kind is a
 * new resolver (and, for 017, a new edge source) — nothing here changes.
 */
export type LinkedKind =
  | "souvenir"
  | "item"
  | "fitness_workout"
  | "plant"
  | "code_project"
  | "person"
  | "place"
  /** 017: a réalisation, only as the source of its people and places links. */
  | "achievement";

/** Display order of the Liés groups. */
export const LINKED_KINDS: readonly LinkedKind[] = [
  "souvenir",
  "item",
  "fitness_workout",
  "plant",
  "code_project",
  "person",
  "place",
  "achievement",
];

export type EntityRef = { kind: LinkedKind; id: string };

/**
 * What a link means (017 FR-007): a simple link, or an item's « Conseillé par » / « Prêté à »
 * person. Edges without a role are simple links.
 */
export type LinkRole = "linked" | "recommended_by" | "loaned_to";

/** One stored link, from the entity that owns it to its target. */
export type LinkEdge = {
  from: EntityRef;
  to: EntityRef;
  role?: LinkRole;
  /** `loaned_to`: the loan day (`loanedAt`), shown « depuis le 8 nov. ». */
  since?: string | null;
};

export type LinkDirection = "incoming" | "outgoing";

export type LinkedSummary = {
  title: string;
  /** Calendar day ("YYYY-MM-DD") or ISO instant; drives "newest first" and the date line. */
  date: string | null;
  /** First words of the user's own text (souvenir body), shown in the voice font. */
  excerpt: string | null;
  /** Item type for `item` targets (icon, cover), else null. */
  itemType: ItemType | null;
  /** An archived project (020): its row says « Archivé ». */
  archived?: boolean;
  /** A deleted person or place (017 FR-017): « Camille · supprimé », still removable. */
  deleted?: true;
};

export type LinkedEntry = {
  ref: EntityRef;
  direction: LinkDirection;
  /** null when the target no longer exists: rendered « Élément supprimé » (015 edge case). */
  summary: LinkedSummary | null;
  role?: LinkRole;
  since?: string | null;
};

export type LinkedGroup = { kind: LinkedKind; entries: LinkedEntry[] };

export type LinkResolver = (id: string) => Promise<LinkedSummary | undefined>;

export type LinkEdgeSource = {
  edges(): Promise<LinkEdge[]>;
  subscribe(listener: () => void): Unsubscribe;
};

const refKey = (ref: EntityRef): string => `${ref.kind}:${ref.id}`;
const sameRef = (a: EntityRef, b: EntityRef): boolean => a.kind === b.kind && a.id === b.id;

/** 015: each live souvenir owns its links. */
export function souvenirLinkEdges(souvenirs: readonly Souvenir[]): LinkEdge[] {
  return souvenirs
    .filter((souvenir) => souvenir.deletedAt === null)
    .flatMap((souvenir) =>
      souvenir.links.map((link) => ({
        from: { kind: "souvenir" as const, id: souvenir.id },
        to: { kind: link.kind, id: link.id },
      })),
    );
}

type Neighbour = Pick<LinkedEntry, "ref" | "direction" | "role" | "since">;

/**
 * Entities linked to `target`, in edge order, each once per role (an edge in both directions
 * counts once): Camille can be an item's recommender and, separately, a simple link.
 */
export function linkedNeighbours(target: EntityRef, edges: readonly LinkEdge[]): Neighbour[] {
  const seen = new Set<string>();
  const result: Neighbour[] = [];
  for (const edge of edges) {
    const base: Pick<Neighbour, "ref" | "direction"> | null = sameRef(edge.to, target)
      ? { ref: edge.from, direction: "incoming" }
      : sameRef(edge.from, target)
        ? { ref: edge.to, direction: "outgoing" }
        : null;
    if (base === null || sameRef(base.ref, target)) continue;
    const key = `${refKey(base.ref)}|${edge.role ?? "linked"}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      ...base,
      ...(edge.role !== undefined ? { role: edge.role } : {}),
      ...(edge.since !== undefined ? { since: edge.since } : {}),
    });
  }
  return result;
}

function newestFirst(a: LinkedEntry, b: LinkedEntry): number {
  if (a.summary === null || b.summary === null) {
    return Number(a.summary === null) - Number(b.summary === null);
  }
  const [da, db] = [a.summary.date, b.summary.date];
  if (da === db) return 0;
  if (da === null) return 1;
  if (db === null) return -1;
  return da < db ? 1 : -1;
}

/** Groups by kind (display order), newest first inside a group, dangling entries last. */
export function groupLinkedEntries(entries: readonly LinkedEntry[]): LinkedGroup[] {
  return LINKED_KINDS.map((kind) => ({
    kind,
    entries: entries.filter((entry) => entry.ref.kind === kind).sort(newestFirst),
  })).filter((group) => group.entries.length > 0);
}

/** First words of a text for a one-line excerpt, cut on a word boundary. */
export function firstWords(text: string | null, maxLength = 90): string | null {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  if (flat === "") return null;
  if (flat.length <= maxLength) return flat;
  const cut = flat.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.]+$/, "")}…`;
}

export function souvenirSummary(souvenir: Souvenir): LinkedSummary {
  return {
    title: souvenir.title,
    date: souvenir.occurredOn,
    excerpt: firstWords(souvenir.body),
    itemType: null,
  };
}

export function itemSummary(item: Item): LinkedSummary {
  return { title: item.title, date: item.createdAt, excerpt: null, itemType: item.type };
}

export function workoutSummary(workout: FitnessWorkoutLog): LinkedSummary {
  return { title: workout.title, date: workout.calendarDate, excerpt: null, itemType: null };
}

export function plantSummary(plant: Plant): LinkedSummary {
  return { title: plant.title, date: null, excerpt: null, itemType: null };
}

/** 020: a project, dated by its last day of code (« Dernière avancée : … »). */
export function codeProjectSummary(
  project: CodeProject,
  lastProgressOn: string | null,
): LinkedSummary {
  return {
    title: project.name,
    date: lastProgressOn,
    excerpt: null,
    itemType: null,
    ...(project.archivedAt !== null ? { archived: true } : {}),
  };
}

/** 020: each live project owns its links to items (and to people and places with 017). */
export function codeProjectLinkEdges(projects: readonly CodeProject[]): LinkEdge[] {
  return projects
    .filter((project) => project.deletedAt === null)
    .flatMap((project) =>
      project.links.map((link) => ({
        from: { kind: "code_project" as const, id: project.id },
        to: { kind: link.kind, id: link.id },
      })),
    );
}

export function codeProjectEdgeSource(store: {
  list(): Promise<CodeProject[]>;
  subscribe(listener: () => void): Unsubscribe;
}): LinkEdgeSource {
  return {
    edges: async () => codeProjectLinkEdges(await store.list()),
    subscribe: (listener) => store.subscribe(listener),
  };
}

/** Resolver over any store with soft deletes: a deleted or unknown row resolves to undefined. */
export function resolverFrom<T extends { deletedAt: string | null }>(
  get: (id: string) => Promise<T | undefined>,
  summarize: (row: T) => LinkedSummary,
): LinkResolver {
  return async (id) => {
    const row = await get(id);
    return row === undefined || row.deletedAt !== null ? undefined : summarize(row);
  };
}

export function souvenirEdgeSource(
  store: Pick<SouvenirStore, "list" | "subscribe">,
): LinkEdgeSource {
  return {
    edges: async () => souvenirLinkEdges(await store.list()),
    subscribe: (listener) => store.subscribe(listener),
  };
}

export type LinkViewDeps = {
  sources: readonly LinkEdgeSource[];
  /** Kinds without a resolver are not shown (e.g. 017 kinds before their stores exist). */
  resolvers: Partial<Record<LinkedKind, LinkResolver>>;
  /** Extra stores whose changes can alter a summary (titles, deletions). */
  watch?: readonly ((listener: () => void) => Unsubscribe)[];
  /**
   * 017: maps a reference to the entity it shows (a merged person to its survivor), read once
   * per query; edges and the target go through it before matching.
   */
  canonical?: () => Promise<(ref: EntityRef) => EntityRef>;
};

export type LinkView = {
  linkedTo(target: EntityRef): Promise<LinkedGroup[]>;
  /** Summary of one entity; null when deleted, unknown or of a kind with no resolver. */
  resolve(ref: EntityRef): Promise<LinkedSummary | null>;
  subscribe(listener: () => void): Unsubscribe;
};

export function createLinkView({
  sources,
  resolvers,
  watch = [],
  canonical,
}: LinkViewDeps): LinkView {
  return {
    async linkedTo(target) {
      const [edgeLists, canon] = await Promise.all([
        Promise.all(sources.map((source) => source.edges())),
        canonical?.(),
      ]);
      const raw = edgeLists.flat();
      const edges = canon
        ? raw.map((edge) => ({ ...edge, from: canon(edge.from), to: canon(edge.to) }))
        : raw;
      const neighbours = linkedNeighbours(canon ? canon(target) : target, edges).filter(
        ({ ref }) => resolvers[ref.kind] !== undefined,
      );
      const entries = await Promise.all(
        neighbours.map(async (neighbour): Promise<LinkedEntry> => ({
          ...neighbour,
          summary: (await resolvers[neighbour.ref.kind]!(neighbour.ref.id)) ?? null,
        })),
      );
      return groupLinkedEntries(entries);
    },

    async resolve(ref) {
      return (await resolvers[ref.kind]?.(ref.id)) ?? null;
    },

    subscribe(listener) {
      const unsubscribers = [
        ...sources.map((source) => source.subscribe(listener)),
        ...watch.map((subscribe) => subscribe(listener)),
      ];
      return () => {
        for (const unsubscribe of unsubscribers) unsubscribe();
      };
    },
  };
}
