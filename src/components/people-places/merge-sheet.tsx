"use client";

import { Search } from "lucide-react";
import { useState } from "react";

import { possibleDuplicates } from "@/application/people-places/duplicates";
import { rankByName } from "@/application/people-places/people-search";
import { getPeopleMergeActions } from "@/composition/client";
import { useLinked } from "@/components/links/use-linked";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import type { NamedEntity } from "@/domain/named-entity";
import { t, tPlural } from "@/i18n";
import type { EntityConfig } from "./entity-config";
import { EntityTile } from "./entity-tile";
import { clearMergeFlash, setMergeFlash } from "./merge-flash";

/**
 * « Fusionner avec… » (017 FR-015, ui-routes § Merge flow): pick the person (or place) to keep,
 * then confirm with the number of links that move. No undo, so the confirmation says it all.
 * Possible duplicates come first. On success the caller opens the target's page, where
 * « Fusion faite… » shows once.
 */
export function MergeSheet({
  config,
  source,
  candidates,
  onClose,
  onMerged,
  initialTarget = null,
}: {
  config: EntityConfig;
  /** The one that goes away; the sheet is open while set. */
  source: NamedEntity | null;
  /** Every live person (or place); the source is left out. */
  candidates: readonly NamedEntity[];
  onClose: () => void;
  onMerged: (target: NamedEntity) => void;
  /** « Fusionner avec Camille » from a duplicate's row: straight to the confirmation. */
  initialTarget?: NamedEntity | null;
}) {
  if (source === null) return null;
  return (
    <MergeSheetBody
      key={source.id}
      config={config}
      source={source}
      candidates={candidates}
      onClose={onClose}
      onMerged={onMerged}
      initialTarget={initialTarget}
    />
  );
}

function MergeSheetBody({
  config,
  source,
  candidates,
  onClose,
  onMerged,
  initialTarget,
}: {
  config: EntityConfig;
  source: NamedEntity;
  candidates: readonly NamedEntity[];
  onClose: () => void;
  onMerged: (target: NamedEntity) => void;
  initialTarget: NamedEntity | null;
}) {
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<NamedEntity | null>(initialTarget);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { groups } = useLinked({ kind: config.kind, id: source.id });
  const linkCount = groups?.flatMap((group) => group.entries).length ?? null;

  const others = candidates.filter((row) => row.id !== source.id && row.deletedAt === null);
  const twins = new Set(possibleDuplicates([source, ...others]).get(source.id) ?? []);
  const shown = rankByName(others, query).sort(
    (a, b) => Number(twins.has(b.id)) - Number(twins.has(a.id)),
  );

  async function merge(into: NamedEntity) {
    setBusy(true);
    setFailed(false);
    // Set first: once merged, the source's page may already move to the target.
    setMergeFlash(into.id, t("people.merge.done").replace("{name}", into.name));
    try {
      const survivor = await (await getPeopleMergeActions()).merge(config.kind, source.id, into.id);
      onMerged(survivor);
    } catch {
      clearMergeFlash();
      setFailed(true);
      setBusy(false);
    }
  }

  if (target !== null) {
    const names = { source: source.name, target: target.name };
    const fill = (text: string) =>
      text.replaceAll("{source}", names.source).replaceAll("{target}", names.target);
    const body =
      linkCount === null
        ? null
        : linkCount === 0
          ? fill(t("people.merge.bodyEmpty"))
          : fill(tPlural("people.merge.body", linkCount));
    // Its own key: a new dialog, so focus moves into it (the picked row is gone).
    return (
      <Sheet
        key="confirm"
        open
        onClose={onClose}
        title={fill(t("people.merge.confirm"))}
        testId="merge-confirm"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setTarget(null)} disabled={busy}>
              {t("action.cancel")}
            </Button>
            <Button onClick={() => void merge(target)} disabled={busy} data-testid="merge-submit">
              {t("people.merge.submit")}
            </Button>
          </div>
        }
      >
        <p className="text-encre" data-testid="merge-body">
          {body}
        </p>
        {failed ? (
          <p role="alert" className="mt-2 text-sm font-medium text-erreur">
            {t("people.error.generic")}
          </p>
        ) : null}
      </Sheet>
    );
  }

  return (
    <Sheet
      key="pick"
      open
      onClose={onClose}
      title={t("people.merge.title").replace("{name}", source.name)}
      testId="merge-sheet"
    >
      <div className="flex flex-col gap-3 pb-2">
        <label className="relative block">
          <span className="sr-only">{t(config.searchKey)}</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-sourdine"
            strokeWidth={1.75}
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(config.searchKey)}
            autoComplete="off"
            className="min-h-11 w-full rounded-control border border-controle bg-carte pr-3 pl-10 text-base text-encre placeholder:text-sm placeholder:text-sourdine focus-visible:border-plume"
            data-testid="merge-search"
          />
        </label>
        {shown.length === 0 ? (
          <p className="py-2 text-sourdine" role="status">
            {query.trim() === ""
              ? t("people.merge.empty")
              : t(config.noMatchKey).replace("{query}", query.trim())}
          </p>
        ) : (
          <ul className="flex flex-col">
            {shown.map((row) => (
              <li key={row.id} className="border-t border-trait first:border-t-0">
                <button
                  type="button"
                  onClick={() => setTarget(row)}
                  className="flex min-h-14 w-full items-center gap-3 rounded-control px-1 py-2 text-left hover:bg-brume"
                  data-testid="merge-candidate"
                >
                  <EntityTile kind={config.kind} name={row.name} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-semibold text-encre">
                    {row.name}
                  </span>
                  {twins.has(row.id) ? <DuplicateTag /> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

/** « Doublon possible »: a quiet tag, never a warning colour (no red except real errors). */
export function DuplicateTag() {
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full bg-brume px-2 py-0.5 text-xs font-semibold text-sourdine"
      data-testid="duplicate-tag"
    >
      {t("people.duplicate")}
    </span>
  );
}
