import { formatHlc, parseHlc, receiveHlc, type Hlc } from "@/domain/clock";
import {
  cookbookToWire,
  mergeCookbook,
  wireToCookbook,
  type CookbookWire,
} from "@/domain/cookbook";
import type { CookbookRepository } from "@/application/ports/cookbook-repository";
import type { ItemRepository } from "@/application/ports/item-repository";
import { createListCookbooks } from "./list-cookbooks";
import { createUpsertCookbook } from "./upsert-cookbook";
import { searchCookbooks as filterCookbooks } from "./search-cookbooks";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { Cookbook } from "@/domain/cookbook";
import { resolveRemoteWire } from "@/application/sync/remote-rows";

export type CookbookUseCasesDeps = {
  repository: CookbookRepository;
  meta: ItemRepository["meta"];
  idGenerator: IdGenerator;
  now: () => number;
};

export type CookbookUseCases = {
  listCookbooks(): Promise<Cookbook[]>;
  searchCookbooks(query: string): Promise<Cookbook[]>;
  upsertCookbook(input: import("@/domain/cookbook").UpsertCookbookInput): Promise<Cookbook>;
  getCookbook(id: string): Promise<Cookbook | undefined>;
  applyRemote(rows: CookbookWire[]): Promise<void>;
  subscribe(listener: () => void): () => void;
};

const COOKBOOK_CODEC = {
  toWire: (cookbook: Cookbook) => cookbookToWire(cookbook),
  fromWire: wireToCookbook,
  merge: mergeCookbook,
};

export function createCookbookUseCases(deps: CookbookUseCasesDeps): CookbookUseCases {
  const list = createListCookbooks(deps);
  const upsert = createUpsertCookbook(deps);
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  async function deviceId(): Promise<string> {
    const existing = await deps.meta.get("deviceId");
    if (existing !== undefined) return existing;
    const created = deps.idGenerator.newId();
    await deps.meta.set("deviceId", created);
    return created;
  }

  async function loadClock(): Promise<Hlc | null> {
    const state = await deps.meta.get("hlcState");
    return state === undefined ? null : parseHlc(state);
  }

  return {
    listCookbooks: () => list.listCookbooks(),
    searchCookbooks: async (query) => filterCookbooks(await list.listCookbooks(), query),
    upsertCookbook: (input) => upsert.upsertCookbook(input),
    getCookbook: (id) => deps.repository.get(id),
    subscribe: (listener) => deps.repository.subscribe(listener),

    applyRemote: (rows) =>
      serialized(async () => {
        const id = await deviceId();
        let clock = await loadClock();
        for (const remote of rows) {
          for (const stamp of Object.values(remote.fields_updated_at)) {
            clock = receiveHlc(clock, stamp, id, deps.now());
          }
          // A cookbook edited here since its last push keeps those edits and stays queued.
          await deps.repository.resolveRemote(remote.id, (local) =>
            resolveRemoteWire(COOKBOOK_CODEC, local, remote),
          );
        }
        if (clock !== null) await deps.meta.set("hlcState", formatHlc(clock));
      }),
  };
}
