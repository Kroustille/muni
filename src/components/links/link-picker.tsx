"use client";

import { Check, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LinkCandidate } from "@/application/links/link-search";
import { LINKED_KINDS, type EntityRef, type LinkedKind } from "@/application/links/link-view";
import type { ItemType } from "@/domain/item";
import { getClientLinks } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { t, type MessageKey } from "@/i18n";
import { LINKED_KIND_LABEL } from "./link-visual";
import { LinkedRowContent } from "./linked-row";

/** Chips of the picker (016 ui-routes): items split by type, other kinds as themselves. */
type PickerFilter = "all" | "book" | "movie" | "music" | "recipe" | Exclude<LinkedKind, "item">;

const ITEM_FILTERS: { filter: PickerFilter; types: readonly ItemType[] }[] = [
  { filter: "book", types: ["book"] },
  { filter: "movie", types: ["movie"] },
  { filter: "music", types: ["music_artist", "music_track"] },
  { filter: "recipe", types: ["recipe"] },
];

function filtersFor(kinds: readonly LinkedKind[]): PickerFilter[] {
  const filters: PickerFilter[] = [];
  if (kinds.includes("item")) filters.push(...ITEM_FILTERS.map((entry) => entry.filter));
  for (const kind of kinds) if (kind !== "item") filters.push(kind);
  return filters.length > 1 ? ["all", ...filters] : [];
}

function matchesFilter(candidate: LinkCandidate, filter: PickerFilter): boolean {
  if (filter === "all") return true;
  const itemFilter = ITEM_FILTERS.find((entry) => entry.filter === filter);
  if (itemFilter) {
    return (
      candidate.ref.kind === "item" &&
      candidate.summary.itemType !== null &&
      itemFilter.types.includes(candidate.summary.itemType)
    );
  }
  return candidate.ref.kind === filter;
}

const keyOf = (ref: EntityRef): string => `${ref.kind}:${ref.id}`;

export type LinkPickerProps = {
  open: boolean;
  onClose: () => void;
  /** Kinds this entity can be linked to (on an item before 017: souvenirs only). */
  kinds: readonly LinkedKind[];
  /** What is linked now; shown as removable chips. */
  initialSelection: readonly LinkCandidate[];
  /** « Terminé »: receives the whole new selection. */
  onDone: (selection: LinkCandidate[]) => Promise<void> | void;
  /** Never offered (the entity itself). */
  exclude?: EntityRef;
  /** Most targets the selection may hold (a souvenir stores at most 10 links). */
  maxSelected?: number;
};

/** Shared « Relier à… » sheet (016 FR-035; fulfils 015 T1525): search the whole local library. */
export function LinkPicker(props: LinkPickerProps) {
  if (!props.open) return null;
  return <LinkPickerSheet {...props} />;
}

function LinkPickerSheet({
  onClose,
  kinds,
  initialSelection,
  onDone,
  exclude,
  maxSelected,
}: LinkPickerProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PickerFilter>("all");
  const [results, setResults] = useState<LinkCandidate[]>([]);
  const [selection, setSelection] = useState<LinkCandidate[]>(() => [...initialSelection]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const filters = useMemo(() => filtersFor(kinds), [kinds]);
  const kindsKey = kinds.join(",");

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void getClientLinks().then(async (links) => {
        const found = await links.linkSearch.search(query, kindsKey.split(",") as LinkedKind[]);
        if (!cancelled) setResults(found);
      });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, kindsKey]);

  const selectedKeys = new Set(selection.map((candidate) => keyOf(candidate.ref)));
  const full = maxSelected !== undefined && selection.length >= maxSelected;
  const visible = results.filter(
    (candidate) =>
      matchesFilter(candidate, filter) &&
      (exclude === undefined || keyOf(candidate.ref) !== keyOf(exclude)),
  );
  const groups = LINKED_KINDS.map((kind) => ({
    kind,
    rows: visible.filter((candidate) => candidate.ref.kind === kind),
  })).filter((group) => group.rows.length > 0);

  const toggle = (candidate: LinkCandidate) =>
    setSelection((current) =>
      current.some((entry) => keyOf(entry.ref) === keyOf(candidate.ref))
        ? current.filter((entry) => keyOf(entry.ref) !== keyOf(candidate.ref))
        : [...current, candidate],
    );

  const done = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await onDone(selection);
      onClose();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("links.link")}
      testId="link-picker"
      initialFocusRef={searchRef}
      footer={
        <div className="flex flex-col gap-2">
          {failed ? (
            <p role="alert" className="text-sm text-erreur">
              {t("links.picker.error")}
            </p>
          ) : null}
          <Button
            fullWidth
            disabled={busy}
            onClick={() => void done()}
            data-testid="link-picker-done"
          >
            {t("links.picker.done")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 pt-1">
        <label className="flex min-h-11 items-center gap-2 rounded-control border border-controle bg-carte px-3 focus-within:outline-2 focus-within:outline-plume">
          <Search className="size-5 shrink-0 text-sourdine" strokeWidth={1.75} aria-hidden />
          <span className="sr-only">{t("links.picker.search")}</span>
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("links.picker.search")}
            className="min-w-0 flex-1 bg-transparent text-base outline-none"
            autoComplete="off"
          />
        </label>

        {filters.length > 0 ? (
          <div
            role="group"
            aria-label={t("links.filters")}
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
          >
            {filters.map((entry) => (
              <FilterChip
                key={entry}
                selected={filter === entry}
                onClick={() => setFilter(entry)}
                className="shrink-0"
                data-testid={`link-picker-kind-${entry}`}
              >
                {t(`links.filter.${entry}` as MessageKey)}
              </FilterChip>
            ))}
          </div>
        ) : null}

        {selection.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="surtitre">{t("links.picker.selected")}</h3>
            {full ? (
              <p className="text-sm text-sourdine" data-testid="link-picker-full">
                {t("links.picker.max").replace("{count}", String(maxSelected))}
              </p>
            ) : null}
            <ul className="flex flex-wrap gap-2">
              {selection.map((candidate) => (
                <li key={keyOf(candidate.ref)}>
                  <button
                    type="button"
                    onClick={() => toggle(candidate)}
                    aria-label={t("links.picker.remove").replace(
                      "{title}",
                      candidate.summary.title,
                    )}
                    className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-plume bg-plume-pale pr-2 pl-3.5 text-sm font-semibold text-plume"
                  >
                    <span className="truncate">{candidate.summary.title}</span>
                    <X className="size-4 shrink-0" strokeWidth={2} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {groups.length === 0 ? (
          <p className="py-4 text-sm text-sourdine">
            {query.trim() === ""
              ? t("links.picker.nothing")
              : t("links.picker.empty").replace("{query}", query.trim())}
          </p>
        ) : (
          groups.map((group) => (
            <section key={group.kind} className="flex flex-col">
              <h3 className="surtitre pt-1 pb-1">{t(LINKED_KIND_LABEL[group.kind])}</h3>
              <ul className="flex flex-col">
                {group.rows.map((candidate) => {
                  const selected = selectedKeys.has(keyOf(candidate.ref));
                  return (
                    <li
                      key={keyOf(candidate.ref)}
                      className="border-t border-trait first:border-t-0"
                    >
                      <button
                        type="button"
                        aria-pressed={selected}
                        disabled={full && !selected}
                        onClick={() => toggle(candidate)}
                        data-testid="link-picker-result"
                        className="grid min-h-14 w-full grid-cols-[2.25rem_minmax(0,1fr)_1.5rem] items-center gap-3 py-2 text-left disabled:opacity-50"
                      >
                        <LinkedRowContent kind={candidate.ref.kind} summary={candidate.summary} />
                        <span
                          aria-hidden
                          className={`flex size-6 items-center justify-center rounded-full border ${
                            selected ? "border-plume bg-plume text-carte" : "border-controle"
                          }`}
                        >
                          {selected ? <Check className="size-4" strokeWidth={2.4} /> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </Sheet>
  );
}
