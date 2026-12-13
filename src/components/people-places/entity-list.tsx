"use client";

import { Merge, Plus, Search, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { possibleDuplicates } from "@/application/people-places/duplicates";
import type { EntityCounts } from "@/application/people-places/entity-counts";
import { rankByName } from "@/application/people-places/people-search";
import { getPeoplePlacesUseCases } from "@/composition/client";
import { useUndoDelete } from "@/components/UndoToast";
import { ListRow } from "@/components/rows/ListRow";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import type { NamedEntity } from "@/domain/named-entity";
import { t, tPlural } from "@/i18n";
import type { EntityConfig } from "./entity-config";
import { EntitySheet } from "./entity-sheet";
import { EntityTile } from "./entity-tile";
import { DuplicateTag, MergeSheet } from "./merge-sheet";
import { useEntityDirectory } from "./use-entities";

const ACTION_ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left font-semibold hover:bg-brume";

/** « 3 souvenirs · 2 conseils · 1 prêt » under a name; places only count souvenirs and links. */
export function countsLine(counts: EntityCounts): string {
  const parts = [
    counts.souvenirs > 0 ? tPlural("people.summary.souvenirs", counts.souvenirs) : null,
    counts.recommended > 0 ? tPlural("people.summary.recommended", counts.recommended) : null,
    counts.loans > 0 ? tPlural("people.summary.loans", counts.loans) : null,
    counts.links > 0 ? tPlural("people.summary.links", counts.links) : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : t("people.summary.none");
}

/**
 * Personnes / Lieux (017 ui-routes, FR-013): every name in French order with what it is linked
 * to, a local accent-insensitive search, « Ajouter » and swipe-left delete with undo.
 */
export function EntityList({ config }: { config: EntityConfig }) {
  const router = useRouter();
  const rows = useEntityDirectory(config);
  const { showUndo } = useUndoDelete();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  // Row actions (long-press, « Actions »): « Fusionner avec… », a duplicate's shortcut, delete.
  const [actionsFor, setActionsFor] = useState<NamedEntity | null>(null);
  const [merging, setMerging] = useState<{
    source: NamedEntity;
    target: NamedEntity | null;
  } | null>(null);
  const entities = rows?.map((row) => row.entity) ?? [];
  // FR-016: « Doublon possible » on names equal ignoring case, accents and spaces.
  const twins = possibleDuplicates(entities);
  const twinsOf = (entity: NamedEntity): NamedEntity[] =>
    (twins.get(entity.id) ?? []).flatMap((id) => entities.filter((other) => other.id === id));

  const shown =
    rows === undefined || query.trim() === ""
      ? rows
      : rankByName(
          rows.map((row) => ({ ...row, name: row.entity.name })),
          query,
        );

  async function remove(entity: NamedEntity) {
    const useCases = config.useCases(await getPeoplePlacesUseCases());
    await useCases.remove(entity.id);
    showUndo({
      message: t(config.deletedKey).replace("{name}", entity.name),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        await useCases.restore(entity.id);
      },
    });
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:pt-8">
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate">{t(config.titleKey)}</h1>
          <p
            className="min-h-5 text-[0.8125rem] leading-snug font-medium text-sourdine"
            data-testid={`${config.testId}-count`}
          >
            {rows ? tPlural(config.countKey, rows.length) : ""}
          </p>
        </div>
        <IconButton
          label={t(config.addKey)}
          icon={<Plus className="size-5" strokeWidth={2} />}
          onClick={() => setCreating(true)}
          data-testid={`${config.testId}-add`}
        />
      </header>

      {rows === undefined ? (
        <div aria-busy="true" className="min-h-40" />
      ) : rows.length === 0 ? (
        <p className="py-6 text-sourdine" data-testid={`${config.testId}-empty`}>
          {t(config.emptyKey)}
        </p>
      ) : (
        <>
          <label className="relative block">
            <span className="sr-only">{t(config.searchKey)}</span>
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-sourdine"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t(config.searchKey)}
              autoComplete="off"
              enterKeyHint="search"
              className="min-h-11 w-full rounded-control border border-controle bg-carte pr-3 pl-10 text-base text-encre placeholder:text-sm placeholder:text-sourdine focus-visible:border-plume"
              data-testid={`${config.testId}-search`}
            />
          </label>
          {shown && shown.length === 0 ? (
            <p className="py-4 text-sourdine" role="status">
              {t(config.noMatchKey).replace("{query}", query.trim())}
            </p>
          ) : (
            <ul className="flex flex-col">
              {shown?.map(({ entity, counts }) => (
                <ListRow
                  key={entity.id}
                  itemId={entity.id}
                  href={config.href(entity.id)}
                  testId={`${config.testId}-row`}
                  title={entity.name}
                  meta={countsLine(counts)}
                  leading={<EntityTile kind={config.kind} name={entity.name} />}
                  trailing={twins.has(entity.id) ? <DuplicateTag /> : undefined}
                  onActions={() => setActionsFor(entity)}
                  swipeLeft={{
                    label: t("people.menu.delete"),
                    icon: <Trash2 className="size-5" strokeWidth={2} aria-hidden />,
                    onCommit: () => remove(entity),
                  }}
                />
              ))}
            </ul>
          )}
        </>
      )}

      <Sheet
        open={actionsFor !== null}
        onClose={() => setActionsFor(null)}
        title={actionsFor?.name ?? ""}
        testId={`${config.testId}-actions-sheet`}
      >
        {actionsFor !== null ? (
          <ul className="flex flex-col pb-2">
            {twinsOf(actionsFor).map((twin) => (
              <li key={twin.id}>
                <button
                  type="button"
                  className={ACTION_ROW}
                  onClick={() => {
                    setMerging({ source: actionsFor, target: twin });
                    setActionsFor(null);
                  }}
                  data-testid={`${config.testId}-merge-twin`}
                >
                  <Merge className="size-5 text-sourdine" strokeWidth={1.75} aria-hidden />
                  {t("people.merge.with").replace("{name}", twin.name)}
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                className={ACTION_ROW}
                onClick={() => {
                  setMerging({ source: actionsFor, target: null });
                  setActionsFor(null);
                }}
                data-testid={`${config.testId}-actions-merge`}
              >
                <Merge className="size-5 text-sourdine" strokeWidth={1.75} aria-hidden />
                {t("people.menu.merge")}
              </button>
            </li>
            <li>
              <button
                type="button"
                className={ACTION_ROW}
                onClick={() => {
                  void remove(actionsFor);
                  setActionsFor(null);
                }}
                data-testid={`${config.testId}-actions-delete`}
              >
                <Trash2 className="size-5 text-sourdine" strokeWidth={1.75} aria-hidden />
                {t("people.menu.delete")}
              </button>
            </li>
          </ul>
        ) : null}
      </Sheet>

      <MergeSheet
        config={config}
        source={merging?.source ?? null}
        initialTarget={merging?.target ?? null}
        candidates={entities}
        onClose={() => setMerging(null)}
        onMerged={(target) => {
          setMerging(null);
          router.push(config.href(target.id));
        }}
      />

      <EntitySheet
        config={config}
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(entity) => router.push(config.href(entity.id))}
      />
    </main>
  );
}
