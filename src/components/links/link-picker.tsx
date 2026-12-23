"use client";

import { Check, MapPin, Plus, Search, UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LinkCandidate } from "@/application/links/link-search";
import {
  LINKED_KINDS,
  type EntityRef,
  type LinkedKind,
  type LinkRole,
} from "@/application/links/link-view";
import { entitySummary } from "@/application/people-places/item-edges";
import { moveRole } from "@/application/people-places/link-actions";
import { normalizeText } from "@/domain/text";
import type { ItemType } from "@/domain/item";
import { getClientLinks, getPeoplePlacesUseCases } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { t, type MessageKey } from "@/i18n";
import { LINKED_KIND_LABEL } from "./link-visual";
import { LinkedRowContent } from "./linked-row";
import { createLivePicks, withCandidate, type LivePicks } from "./live-picks";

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
  /** « Terminé »: receives the whole new selection. Unused when `live`. */
  onDone?: (selection: LinkCandidate[], roles: LinkPickerRoles) => Promise<void> | void;
  /** Never offered (the entity itself, who holds a role on it). */
  exclude?: EntityRef | readonly EntityRef[];
  /** Most targets the selection may hold (a souvenir stores at most 20 links). */
  maxSelected?: number;
  /**
   * 017: roles a selected person can hold on this item (« Lien simple » first); none: no role
   * chips. A role is held by one person at a time (research R6).
   */
  roleChoices?: readonly LinkRole[];
  /** Roles of the starting selection, by `kind:id`. */
  initialRoles?: Readonly<Record<string, LinkRole>>;
  /** The field's name (« Avec »), when it isn't « Relier à… ». */
  title?: string;
  /** Test id of the sheet (default `link-picker`). */
  testId?: string;
  /**
   * 028: on a page, each pick is saved at once. No « Terminé », and no roles: they have their own
   * line on the page (FR-019).
   */
  live?: LivePicker;
};

export type LivePicker = {
  /** The whole selection, and who this pick created (« Annuler » takes them away too). */
  onPick(selection: readonly LinkCandidate[], created: LinkCandidate | null): Promise<void>;
  /** Once per opening, however it ends, after the last pick is saved. */
  onClosed(): void;
};

/** « Terminé » hands back, with the selection, each selected person's role (017). */
export type LinkPickerRoles = Readonly<Record<string, LinkRole>>;

/** Shared « Relier à… » sheet (016 FR-035; fulfils 015 T1525): search the whole local library. */
export function LinkPicker(props: LinkPickerProps) {
  if (!props.open) return null;
  return <LinkPickerSheet {...props} />;
}

/** The people and places kinds a create row can make (« Nouvelle personne « … » »). */
const CREATE_KINDS = [
  { kind: "person", labelKey: "links.picker.createPerson", icon: UserPlus },
  { kind: "place", labelKey: "links.picker.createPlace", icon: MapPin },
] as const;

function LinkPickerSheet({
  onClose,
  kinds,
  initialSelection,
  onDone,
  exclude,
  maxSelected,
  roleChoices: allRoleChoices,
  initialRoles,
  title = t("links.link"),
  testId = "link-picker",
  live,
}: LinkPickerProps) {
  const roleChoices = live ? undefined : allRoleChoices;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PickerFilter>("all");
  const [results, setResults] = useState<LinkCandidate[]>([]);
  // The query `results` answer: the create row waits for them, so it never flashes for a name
  // that exists.
  const [resultsQuery, setResultsQuery] = useState<string | null>(null);
  const [selection, setSelection] = useState<readonly LinkCandidate[]>(() => [...initialSelection]);
  const [roles, setRoles] = useState<Record<string, LinkRole>>(() => ({ ...initialRoles }));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [searchVersion, setSearchVersion] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const livePicks = useLivePicks(live, initialSelection, (saved, someFailed) => {
    setSelection(saved);
    setFailed(someFailed);
  });
  const filters = useMemo(() => filtersFor(kinds), [kinds]);
  const kindsKey = kinds.join(",");

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void getClientLinks().then(async (links) => {
        const found = await links.linkSearch.search(query, kindsKey.split(",") as LinkedKind[]);
        if (!cancelled) {
          setResults(found);
          setResultsQuery(query);
        }
      });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, kindsKey, searchVersion]);

  const selectedKeys = new Set(selection.map((candidate) => keyOf(candidate.ref)));
  const full = maxSelected !== undefined && selection.length >= maxSelected;
  const excluded = new Set([exclude ?? []].flat().map(keyOf));
  const visible = results.filter(
    (candidate) => matchesFilter(candidate, filter) && !excluded.has(keyOf(candidate.ref)),
  );
  const groups = LINKED_KINDS.map((kind) => ({
    kind,
    rows: visible.filter((candidate) => candidate.ref.kind === kind),
  })).filter((group) => group.rows.length > 0);

  const toggle = (candidate: LinkCandidate) => {
    const picked = !selectedKeys.has(keyOf(candidate.ref));
    setSelection((current) => withCandidate(current, candidate, picked));
    if (livePicks !== null) void livePicks[picked ? "add" : "remove"](candidate);
  };

  // 017: « Nouvelle personne « q » » when no person bears exactly that name (same for places).
  const typed = query.trim();
  const creatable = CREATE_KINDS.filter(
    ({ kind }) =>
      kinds.includes(kind) &&
      typed !== "" &&
      resultsQuery === query &&
      (filter === "all" || filter === kind) &&
      ![...results, ...selection].some(
        (candidate) =>
          candidate.ref.kind === kind &&
          normalizeText(candidate.summary.title) === normalizeText(typed),
      ),
  );
  const findOrCreate = async (kind: "person" | "place") => {
    const useCases = await getPeoplePlacesUseCases();
    const entities = kind === "person" ? useCases.people : useCases.places;
    const isNew = (await entities.findByName(typed)) === undefined;
    const entity = await entities.findOrCreate(typed);
    const candidate: LinkCandidate = {
      ref: { kind, id: entity.id },
      summary: entitySummary(entity),
    };
    return { candidate, isNew };
  };
  const create = async (kind: "person" | "place") => {
    setFailed(false);
    if (livePicks !== null) {
      await livePicks.create(() => findOrCreate(kind));
      setSearchVersion((version) => version + 1);
      return;
    }
    try {
      const { candidate } = await findOrCreate(kind);
      setSelection((current) => withCandidate(current, candidate, true));
      setSearchVersion((version) => version + 1);
    } catch {
      setFailed(true);
    }
  };

  /** Each selected person's role; a role moves from its previous holder (research R6). */
  const roleOf = (ref: EntityRef): LinkRole => roles[keyOf(ref)] ?? "linked";
  const chooseRole = (ref: EntityRef, role: LinkRole) => {
    const picked = selection
      .filter((candidate) => candidate.ref.kind === "person")
      .map((candidate) => ({
        ref: { kind: "person" as const, id: candidate.ref.id },
        role: roleOf(candidate.ref),
      }));
    const moved = moveRole(picked, ref.id, role);
    setRoles(Object.fromEntries(moved.map((entry) => [keyOf(entry.ref), entry.role])));
  };

  const done = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const selectedRoles = Object.fromEntries(
        selection.map((candidate) => [keyOf(candidate.ref), roleOf(candidate.ref)]),
      );
      await onDone?.([...selection], selectedRoles);
      onClose();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const failure = failed ? (
    <p role="alert" className="text-sm text-erreur">
      {t("links.picker.error")}
    </p>
  ) : null;

  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      testId={testId}
      initialFocusRef={searchRef}
      footer={
        live ? undefined : (
          <div className="flex flex-col gap-2">
            {failure}
            <Button
              fullWidth
              disabled={busy}
              onClick={() => void done()}
              data-testid="link-picker-done"
            >
              {t("links.picker.done")}
            </Button>
          </div>
        )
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
        {live ? failure : null}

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
                {t("links.picker.max", { count: maxSelected })}
              </p>
            ) : null}
            <ul className="flex flex-wrap gap-2">
              {selection.map((candidate) => (
                <li
                  key={keyOf(candidate.ref)}
                  className={
                    roleChoices && candidate.ref.kind === "person"
                      ? "flex w-full flex-col gap-1.5"
                      : undefined
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggle(candidate)}
                    aria-label={t("links.picker.remove", { title: candidate.summary.title })}
                    data-testid="link-picker-selected"
                    className="inline-flex min-h-11 max-w-full items-center gap-1.5 self-start rounded-full border border-plume bg-plume-pale pr-2 pl-3.5 text-sm font-semibold text-plume"
                  >
                    <span className="truncate">{candidate.summary.title}</span>
                    <X className="size-4 shrink-0" strokeWidth={2} aria-hidden />
                  </button>
                  {roleChoices && candidate.ref.kind === "person" ? (
                    <div
                      role="group"
                      aria-label={t("links.role.group", { name: candidate.summary.title })}
                      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
                    >
                      {roleChoices.map((role) => (
                        <FilterChip
                          key={role}
                          selected={roleOf(candidate.ref) === role}
                          onClick={() => chooseRole(candidate.ref, role)}
                          className="shrink-0"
                          data-testid={`link-role-${role}`}
                        >
                          {t(`links.role.${role}` as MessageKey)}
                        </FilterChip>
                      ))}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {creatable.length > 0 ? (
          <ul className="flex flex-col">
            {creatable.map(({ kind, labelKey, icon: Icon }) => (
              <li key={kind}>
                <button
                  type="button"
                  disabled={full}
                  onClick={() => void create(kind)}
                  data-testid={`link-picker-create-${kind}`}
                  className="grid min-h-14 w-full grid-cols-[2.25rem_minmax(0,1fr)_1.5rem] items-center gap-3 py-2 text-left disabled:opacity-50"
                >
                  <span
                    aria-hidden
                    className="flex size-9 items-center justify-center rounded-[10px] bg-plume-pale text-plume"
                  >
                    <Icon className="size-[1.125rem]" strokeWidth={1.75} />
                  </span>
                  <span className="truncate text-[0.9375rem] font-semibold text-plume">
                    {t(labelKey, { query: typed })}
                  </span>
                  <Plus className="size-5 text-plume" strokeWidth={2} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {groups.length === 0 && creatable.length > 0 ? null : groups.length === 0 ? (
          <p className="py-4 text-sm text-sourdine">
            {query.trim() === ""
              ? t("links.picker.nothing")
              : t("links.picker.empty", { query: query.trim() })}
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

/** The saves of one opening. Every way of closing the sheet ends here: it is no longer shown. */
function useLivePicks(
  live: LivePicker | undefined,
  initial: readonly LinkCandidate[],
  onSettled: (saved: readonly LinkCandidate[], failed: boolean) => void,
): LivePicks | null {
  const latest = useRef({ live, onSettled });
  latest.current = { live, onSettled };
  const [picks] = useState(() =>
    live === undefined
      ? null
      : createLivePicks({
          initial,
          onPick: async (selection, created) => latest.current.live?.onPick(selection, created),
          onClosed: () => latest.current.live?.onClosed(),
          onSettled: (saved, failed) => latest.current.onSettled(saved, failed),
        }),
  );
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      // React's development mode takes the sheet away and back in one go: that isn't closing it.
      queueMicrotask(() => {
        if (!shown.current) void picks?.close();
      });
    };
  }, [picks]);
  return picks;
}
