"use client";

import { PackageCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import type { QuickAddUseCases } from "@/application/quick-add/quick-add";
import {
  statusChoicesFor,
  type AddedEntry,
  type AddedItem,
  type AddedShopping,
  type AddedSouvenir,
  type QuickAddPersonPick,
} from "@/application/quick-add/quick-add-actions";
import {
  availableChips,
  chipOffersIsbnScan,
  detectIsbn,
  existingItem,
  existingItemId,
  splitTrackQuery,
  trimQuery,
  type CatalogHit,
  type CatalogKind,
  type ManualKind,
  type QuickAddChip,
} from "@/application/quick-add/quick-add-query";
import { DEFAULT_ACTIVITY_TIMEZONE, toLocalDateKey } from "@/application/shared/activity-days";
import {
  previewShoppingAdd,
  type ShoppingAddContext,
  type ShoppingUndo,
} from "@/application/shopping/shopping-add";
import { getQuickAddUseCases, getShoppingAdd } from "@/composition/client";
import { FinishDateChoice } from "@/components/items/finish-date-choice";
import { Chip, ChoiceChip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { ideaTextIssue } from "@/domain/ideas/idea-text";
import { buttonClasses } from "@/components/ui/button-styles";
import { useOnline } from "@/components/use-online";
import { normalizeText } from "@/domain/text";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import { readTypedProduct } from "@/domain/shopping/quantity-text";
import { ITEM_TITLE_MAX_LENGTH, type Item, type ItemStatus } from "@/domain/item";
import { useUndoDelete } from "@/components/UndoToast";
import {
  finishedStatusFor,
  type FinishDateChoice as FinishDateChoiceValue,
} from "@/domain/item-finish";
import { t, tPlural } from "@/i18n";

import { QuickAddWithWhom } from "@/components/people-places/quick-add-with-whom";
import { pickableProjects, type PickedProject } from "@/components/ideas/project-picker-sheet";
import { BookAddedExtras } from "./book-added-extras";
import { BookScanButton } from "./book-scan-entry";
import { catalogHitCoverSrc, itemCoverSrc } from "./cover-src";
import { markIdeaCaptureOpen, markIdeaSaved, markIdeaSaveStart } from "./idea-capture-marks";
import { IdeaProjectField } from "./idea-project-field";
import { IdeaSaveRow } from "./idea-save-row";
import { QuickAddField, type QuickAddReturn } from "./quick-add-field";
import {
  addedAnnouncement,
  addLabel,
  catalogHitDomain,
  catalogHitText,
  chipLabel,
  completeHref,
  existingItemMeta,
  gotItAnnouncement,
  itemMatchText,
  itemTypeVisual,
  manualRowText,
  manualVisual,
  shoppingAddedMessage,
  shoppingLabelText,
  souvenirMatchText,
  statusAnnouncement,
} from "./quick-add-labels";
import { ResultRow, type ResultRowState } from "./result-row";
import { livePin, ShoppingQuantityRow, type ShoppingPin } from "./shopping-quantity-row";
import { StatusChoice, statusLabel } from "./status-choice";
import { useQuickAddResults, type CatalogState } from "./use-quick-add-results";

export type QuickAddSession = {
  id: number;
  chip: QuickAddChip;
  query: string;
  /** 024: the project page the sheet opened on; the « Idée » chip's « Projet » starts on it. */
  projectId?: string | null;
};

type RowPhase =
  | { phase: "adding" }
  | { phase: "added"; entry: AddedEntry }
  | { phase: "error" }
  | { phase: "needsArtist" };

/** Before the shopping list is read: every course reads as new (the row shows at once). */
const NO_SHOPPING: ShoppingAddContext = { lines: [], memory: new Map() };

/** The calm undo after a merge or a revive (025 FR-020), kept in the sheet while it is open. */
type ShoppingUndoOffer = { message: string; undo: ShoppingUndo };

function rowState(phase: RowPhase | undefined): ResultRowState {
  if (phase?.phase === "adding") return "adding";
  if (phase?.phase === "added") return "added";
  return "idle";
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col">
      <h3 id={id} className="surtitre px-2 pt-3 pb-1.5">
        {title}
      </h3>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}

function CatalogLine({ children }: { children: ReactNode }) {
  return (
    <p
      data-testid="quick-add-catalog-status"
      role="status"
      className="px-2 py-2 text-sm text-sourdine"
    >
      {children}
    </p>
  );
}

function catalogLine(catalog: CatalogState, kinds: CatalogKind[], query: string): string | null {
  if (kinds.length === 0) return null;
  if (catalog.status === "offline") return t("quickAdd.offline");
  if (catalog.status === "loading") {
    const shown = catalog.previous && kinds.some((kind) => catalog.previous!.hits[kind].length > 0);
    return shown ? null : t("quickAdd.searching");
  }
  if (catalog.status !== "ready") return null;
  const { result } = catalog;
  if (result.failed.length > 0) return t("quickAdd.unavailable");
  if (kinds.every((kind) => result.hits[kind].length === 0)) {
    return detectIsbn(query) !== null ? t("quickAdd.isbnNotFound") : t("quickAdd.noCatalogResult");
  }
  return null;
}

export function QuickAddSheet({
  session,
  onClose,
}: {
  session: QuickAddSession | null;
  onClose: () => void;
}) {
  if (session === null) return null;
  return <QuickAddPanel key={session.id} session={session} onClose={onClose} />;
}

function QuickAddPanel({ session, onClose }: { session: QuickAddSession; onClose: () => void }) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [useCases, setUseCases] = useState<QuickAddUseCases | null>(null);
  const [chip, setChip] = useState<QuickAddChip>(session.chip);
  const [query, setQuery] = useState(session.query);
  const [rows, setRows] = useState<Record<string, RowPhase>>({});
  const [trackArtist, setTrackArtist] = useState("");
  const [shoppingAdded, setShoppingAdded] = useState<string[]>([]);
  // 021 « Idée » chip: titles saved in this session, the save in flight, a failed save.
  const [ideasSaved, setIdeasSaved] = useState<string[]>([]);
  const [ideaSaving, setIdeaSaving] = useState(false);
  const [ideaFailed, setIdeaFailed] = useState(false);
  const ideaPending = useRef(false);
  // 024 « Projet »: the live, non-archived projects, and the one the next ideas go to.
  const [ideaProjects, setIdeaProjects] = useState<PickedProject[]>([]);
  const [ideaProject, setIdeaProject] = useState<PickedProject | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // 025: the shopping list as the add reads it, the quantity the row's controls set, the undo.
  const [shoppingContext, setShoppingContext] = useState<ShoppingAddContext>(NO_SHOPPING);
  const [shoppingPin, setShoppingPin] = useState<ShoppingPin | null>(null);
  const [shoppingUndo, setShoppingUndo] = useState<ShoppingUndoOffer | null>(null);
  const shoppingUndoRef = useRef<ShoppingUndoOffer | null>(null);
  const pending = useRef(new Set<string>());
  const online = useOnline();
  const { showUndo } = useUndoDelete();
  const todayKey = useMemo(
    () => toLocalDateKey(new Date().toISOString(), DEFAULT_ACTIVITY_TIMEZONE) ?? "",
    [],
  );

  useEffect(() => {
    let cancelled = false;
    void getQuickAddUseCases().then((loaded) => {
      if (!cancelled) setUseCases(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 025: the lines and remembered units load with the sheet and follow every item write.
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getShoppingAdd().then((shopping) => {
      if (cancelled) return;
      const load = () =>
        void shopping.loadShoppingAddContext().then(
          (loaded) => {
            if (!cancelled) setShoppingContext(loaded);
          },
          () => undefined,
        );
      unsubscribe = shopping.subscribe(load);
      load();
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  // An undo still offered when the sheet closes moves to the app's toast (FR-020).
  useEffect(() => {
    shoppingUndoRef.current = shoppingUndo;
  }, [shoppingUndo]);
  useEffect(
    () => () => {
      const offer = shoppingUndoRef.current;
      if (offer === null) return;
      showUndo({
        message: offer.message,
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await (await getShoppingAdd()).undoShoppingAdd(offer.undo);
        },
      });
    },
    [showUndo],
  );

  const presetProjectId = session.projectId ?? null;
  useEffect(() => {
    let cancelled = false;
    void pickableProjects().then(
      (projects) => {
        if (cancelled) return;
        setIdeaProjects(projects);
        const preset = projects.find((project) => project.id === presetProjectId);
        if (preset !== undefined) setIdeaProject((current) => current ?? preset);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [presetProjectId]);

  const souvenirs = useCases?.souvenirsEnabled ?? false;
  const activeChip: QuickAddChip = chip === "souvenir" && !souvenirs ? "all" : chip;
  const chips = availableChips({ souvenirs });
  const results = useQuickAddResults({ useCases, query, chip: activeChip, online });
  const trimmed = trimQuery(query);
  const normalized = normalizeText(trimmed);
  const manualKey = (kind: ManualKind): string => ["manual", kind, normalized].join(":");

  // 025: the row's reading of the field, with the pinned quantity while the text reads the same.
  const shoppingReading = useMemo(
    () => previewShoppingAdd(shoppingContext, trimmed),
    [shoppingContext, trimmed],
  );
  const pin = livePin(shoppingPin, shoppingReading.quantity);
  const shoppingPreview = useMemo(
    () =>
      pin === null ? shoppingReading : previewShoppingAdd(shoppingContext, trimmed, pin.quantity),
    [pin, shoppingReading, shoppingContext, trimmed],
  );

  /** A new text drops the pin once it reads another quantity (the typed one wins). */
  const changeQuery = (value: string) => {
    setQuery(value);
    setShoppingPin((current) => livePin(current, readTypedProduct(trimQuery(value)).quantity));
  };

  const pinShoppingQuantity = (next: ShoppingQuantity) =>
    setShoppingPin({ basis: shoppingReading.quantity, quantity: next });

  /** « Annuler » after a merge or a revive: the line exactly as before. */
  const undoShoppingAdd = (offer: ShoppingUndoOffer) => {
    setShoppingUndo(null);
    inputRef.current?.focus();
    void getShoppingAdd().then((shopping) => shopping.undoShoppingAdd(offer.undo));
  };

  const run = useCallback(
    async (key: string, task: () => Promise<AddedEntry>, onAdded?: (entry: AddedEntry) => void) => {
      if (pending.current.has(key)) return;
      pending.current.add(key);
      setRows((current) => ({ ...current, [key]: { phase: "adding" } }));
      try {
        const entry = await task();
        setRows((current) => ({ ...current, [key]: { phase: "added", entry } }));
        setAnnouncement(addedAnnouncement(entry));
        onAdded?.(entry);
      } catch {
        pending.current.delete(key);
        setRows((current) => ({ ...current, [key]: { phase: "error" } }));
      }
    },
    [],
  );

  const addCatalog = (hit: CatalogHit) => {
    if (useCases === null) return;
    void run(hit.key, () => useCases.actions.addCatalogHit(hit));
  };

  /** « Noter l'idée »: the raw text, then the field clears and keeps focus (021 FR-005). */
  const saveIdea = () => {
    if (useCases === null || ideaPending.current || !results.manual.includes("idea")) return;
    const text = query;
    ideaPending.current = true;
    setIdeaSaving(true);
    setIdeaFailed(false);
    markIdeaSaveStart();
    void useCases.actions.addIdea(text, { projectId: ideaProject?.id ?? null }).then(
      (entry) => {
        markIdeaSaved();
        ideaPending.current = false;
        setIdeaSaving(false);
        setIdeasSaved((current) => [...current, entry.title]);
        setAnnouncement(addedAnnouncement(entry));
        setQuery((current) => (current === text ? "" : current));
        inputRef.current?.focus();
      },
      () => {
        ideaPending.current = false;
        setIdeaSaving(false);
        setIdeaFailed(true);
      },
    );
  };

  const addManual = (kind: ManualKind) => {
    if (useCases === null || trimmed === "") return;
    const key = manualKey(kind);
    if (kind === "idea") {
      // The « Autre » row saves the field's raw text: an idea keeps its line breaks (FR-006).
      void run(key, () => useCases.actions.addIdea(query));
      return;
    }
    if (kind === "music_track" && splitTrackQuery(trimmed).artist === null) {
      const artist = trimQuery(trackArtist);
      if (rows[key]?.phase !== "needsArtist" || artist === "") {
        setRows((current) => ({ ...current, [key]: { phase: "needsArtist" } }));
        return;
      }
      void run(key, () => useCases.actions.addManual("music_track", trimmed, { artist }));
      return;
    }
    const title = trimmed;
    if (kind === "shopping") {
      const pinned = pin?.quantity ?? null;
      void run(
        key,
        () => useCases.actions.addShopping(title, pinned),
        (entry) => {
          // FR-022: the field clears and keeps focus so courses can be chained; the controls reset.
          pending.current.delete(key);
          setRows((current) => {
            const next = { ...current };
            delete next[key];
            return next;
          });
          const added = entry as AddedShopping;
          setShoppingAdded((current) => [...current, shoppingLabelText(added.label)]);
          const message = shoppingAddedMessage(added);
          setShoppingUndo(
            message !== null && added.undo !== null ? { message, undo: added.undo } : null,
          );
          if (message !== null) setAnnouncement(message);
          setShoppingPin(null);
          setQuery("");
          inputRef.current?.focus();
        },
      );
      return;
    }
    void run(key, () => useCases.actions.addManual(kind, title));
  };

  const changeStatus = (key: string, entry: AddedItem, status: ItemStatus) => {
    if (useCases === null) return;
    void useCases.actions.setStatus(entry, status).then(
      (updated) => {
        setRows((current) => ({ ...current, [key]: { phase: "added", entry: updated } }));
        setAnnouncement(statusAnnouncement(statusLabel(status)));
      },
      () => setRows((current) => ({ ...current, [key]: { phase: "error" } })),
    );
  };

  const changeFinishDate = (key: string, entry: AddedItem, choice: FinishDateChoiceValue) => {
    if (useCases === null) return;
    void useCases.actions.setFinishDate(entry, choice).then(
      (updated) =>
        setRows((current) => ({ ...current, [key]: { phase: "added", entry: updated } })),
      () => setRows((current) => ({ ...current, [key]: { phase: "error" } })),
    );
  };

  /** 018: « Pas encore chez moi » and « Conseillé par… » under a book just added. */
  const updateBookExtras = (key: string, task: () => Promise<AddedItem>) => {
    void task().then(
      (updated) =>
        setRows((current) => ({ ...current, [key]: { phase: "added", entry: updated } })),
      () => setRows((current) => ({ ...current, [key]: { phase: "error" } })),
    );
  };

  /** 017: « Avec qui ? » under a souvenir just added; each person is linked at once. */
  const addSouvenirPerson = (key: string, entry: AddedSouvenir, pick: QuickAddPersonPick) => {
    if (useCases === null) return;
    void useCases.actions.addSouvenirPerson(entry, pick).then(
      (updated) =>
        setRows((current) => ({ ...current, [key]: { phase: "added", entry: updated } })),
      () => setRows((current) => ({ ...current, [key]: { phase: "error" } })),
    );
  };

  /** Status choice (then « Terminé quand ? »), « Compléter », artist field or error under a row. */
  const rowExtras = (key: string, kind?: ManualKind) => {
    const phase = rows[key];
    if (phase?.phase === "error") {
      // An item title past the cap fails for that reason, not « pour l'instant ».
      const titleTooLong =
        kind !== undefined &&
        kind !== "souvenir" &&
        kind !== "idea" &&
        trimmed.length > ITEM_TITLE_MAX_LENGTH;
      return (
        <p role="alert" className="px-1 text-sm text-erreur">
          {titleTooLong ? t("validation.titleTooLong") : t("quickAdd.error")}
        </p>
      );
    }
    if (phase?.phase === "needsArtist" && kind === "music_track") {
      return (
        <form
          className="flex flex-col gap-2 px-1"
          onSubmit={(event) => {
            event.preventDefault();
            addManual("music_track");
          }}
        >
          <TextField
            label={t("field.artist")}
            value={trackArtist}
            autoFocus
            autoComplete="off"
            onChange={(event) => setTrackArtist(event.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={trimQuery(trackArtist) === ""}>
            {t("quickAdd.trackArtist.confirm")}
          </Button>
        </form>
      );
    }
    if (phase?.phase !== "added") return null;
    const { entry } = phase;
    return (
      <>
        {entry.target === "item" ? (
          <StatusChoice
            choices={statusChoicesFor(entry)}
            value={entry.status}
            onChange={(status) => changeStatus(key, entry, status)}
          />
        ) : null}
        {entry.target === "item" &&
        (entry.itemType === "book" || entry.itemType === "movie") &&
        entry.status === finishedStatusFor(entry.itemType) ? (
          <FinishDateChoice
            key={entry.id}
            type={entry.itemType}
            value={entry.finish}
            todayKey={todayKey}
            onChange={(choice) => changeFinishDate(key, entry, choice)}
          />
        ) : null}
        {entry.target === "item" && entry.itemType === "book" && useCases !== null ? (
          <BookAddedExtras
            entry={entry}
            onNotOwned={(notOwned) =>
              updateBookExtras(key, () => useCases.actions.setNotOwned(entry, notOwned))
            }
            onRecommendedBy={(value) =>
              updateBookExtras(key, () => useCases.actions.setRecommendedBy(entry, value))
            }
          />
        ) : null}
        {entry.target === "souvenir" && useCases?.peopleEnabled ? (
          <QuickAddWithWhom entry={entry} onPick={(pick) => addSouvenirPerson(key, entry, pick)} />
        ) : null}
        <Link
          href={completeHref(entry)}
          onClick={onClose}
          data-testid="quick-add-complete"
          className={buttonClasses({ variant: "quiet", size: "sm", className: "self-start" })}
        >
          {t("quickAdd.complete")}
        </Link>
      </>
    );
  };

  const firstIdleCatalogKey = useMemo(() => {
    if (results.catalog.status !== "ready") return null;
    for (const kind of results.kinds) {
      for (const hit of results.catalog.result.hits[kind]) {
        if (existingItemId(hit, results.index) === null) return hit.key;
      }
    }
    return null;
  }, [results.catalog, results.kinds, results.index]);

  const catalogHits = (kind: CatalogKind): CatalogHit[] => {
    const { catalog } = results;
    if (catalog.status === "ready") return catalog.result.hits[kind];
    if (catalog.status === "loading" && catalog.previous) return catalog.previous.hits[kind];
    return [];
  };

  /** « Je l'ai » on a book already in the library and on the wishlist (018 FR-003). */
  const gotIt = (item: Item) => {
    if (useCases === null) return;
    void useCases.actions.gotIt(item.id).then(() => {
      setAnnouncement(gotItAnnouncement(item.title));
      showUndo({
        message: gotItAnnouncement(item.title),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await useCases.actions.undoGotIt(item.id);
        },
      });
    });
  };

  // A book added in this sheet keeps its own chip: no « Je l'ai » under « Déjà chez toi » too.
  const addedHere = new Set(
    Object.values(rows).flatMap((row) =>
      row.phase === "added" && row.entry.target === "item" ? [row.entry.id] : [],
    ),
  );

  const gotItAction = (item: Item) =>
    item.type === "book" && item.notOwned === true && !addedHere.has(item.id) ? (
      <Button
        variant="secondary"
        size="sm"
        data-testid="quick-add-got-it"
        aria-label={`${t("books.wishlist.gotIt")} · ${item.title}`}
        onClick={() => gotIt(item)}
      >
        <PackageCheck className="size-4" strokeWidth={2} aria-hidden />
        {t("books.wishlist.gotIt")}
      </Button>
    ) : undefined;

  const renderHit = (hit: CatalogHit) => {
    const text = catalogHitText(hit);
    const domain = catalogHitDomain(hit);
    const leading = { kind: "cover" as const, domain, coverSrc: catalogHitCoverSrc(hit) };
    const phase = rows[hit.key];
    const existing = phase === undefined ? existingItem(hit, results.index) : null;
    if (existing !== null) {
      return (
        <ResultRow
          key={hit.key}
          title={text.title}
          meta={existingItemMeta(existing)}
          leading={leading}
          state="exists"
          href={`/items/${existing.id}`}
          onNavigate={onClose}
          action={gotItAction(existing)}
          dataAttributes={{ "data-catalog": hit.kind }}
        />
      );
    }
    return (
      <ResultRow
        key={hit.key}
        title={text.title}
        meta={text.meta}
        leading={leading}
        state={rowState(phase)}
        emphasis={hit.key === firstIdleCatalogKey}
        addLabel={addLabel(text.title)}
        onAdd={() => addCatalog(hit)}
        dataAttributes={{ "data-catalog": hit.kind }}
      >
        {rowExtras(hit.key)}
      </ResultRow>
    );
  };

  const groupHits = (kinds: CatalogKind[]) =>
    kinds.filter((kind) => results.kinds.includes(kind)).flatMap((kind) => catalogHits(kind));

  const bookHits = groupHits(["book"]);
  const movieHits = groupHits(["movie"]);
  const musicHits = groupHits(["music_artist", "music_track"]);
  const line = catalogLine(results.catalog, results.kinds, trimmed);

  const onReturn = (action: QuickAddReturn) => {
    if (action.type === "save") saveIdea();
    else if (results.manual.includes(action.kind)) addManual(action.kind);
  };

  const ideaMode = activeChip === "idea";
  const ideaTooLong = ideaMode && ideaTextIssue(query) === "too_long";

  const footer =
    shoppingAdded.length > 0 || ideasSaved.length > 0 || shoppingUndo !== null ? (
      <div className="flex flex-col gap-1.5">
        {ideasSaved.length > 0 ? (
          <p data-testid="quick-add-idea-saved" className="line-clamp-2 text-sm text-sourdine">
            {tPlural("quickAdd.idea.saved", ideasSaved.length, {
              titles: ideasSaved.join(", "),
            })}
          </p>
        ) : null}
        {shoppingAdded.length > 0 ? (
          <div
            data-testid="quick-add-shopping-added"
            className="flex flex-wrap items-center gap-1.5 text-sm text-sourdine"
          >
            <span>{tPlural("quickAdd.shoppingAdded", shoppingAdded.length)}</span>
            {shoppingAdded.map((title, index) => (
              <Chip key={`${title}-${index}`} domain="shopping">
                {title}
              </Chip>
            ))}
          </div>
        ) : null}
        {shoppingUndo !== null ? (
          <div
            data-testid="quick-add-shopping-undo"
            className="flex items-center justify-between gap-3 text-sm text-encre"
          >
            <span>{shoppingUndo.message}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => undoShoppingAdd(shoppingUndo)}
            >
              {t("action.cancel")}
            </Button>
          </div>
        ) : null}
      </div>
    ) : undefined;

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("quickAdd.title")}
      testId="quick-add-sheet"
      initialFocusRef={inputRef}
      footer={footer}
    >
      <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-2 bg-carte px-4 pt-1 pb-2">
        <QuickAddField
          fieldRef={inputRef}
          chip={activeChip}
          value={query}
          onValueChange={changeQuery}
          onReturn={onReturn}
          trailing={
            chipOffersIsbnScan(activeChip) ? (
              <BookScanButton
                onIsbn={(isbn) => {
                  changeQuery(isbn);
                  inputRef.current?.focus();
                }}
              />
            ) : null
          }
        />
        <div
          role="group"
          aria-label={t("quickAdd.chips")}
          className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
        >
          {chips.map((option) => {
            const selected = option === activeChip;
            return (
              <ChoiceChip
                key={option}
                selected={selected}
                data-testid={`quick-add-chip-${option}`}
                // Keep the field focused (and the phone keyboard open) when switching chips.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (option === "idea" && !selected) markIdeaCaptureOpen();
                  setChip(option);
                }}
                className="shrink-0"
              >
                {chipLabel(option)}
              </ChoiceChip>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col pb-2">
        {ideaMode && (ideaProject !== null || ideaProjects.length > 0) ? (
          <div className="pt-1">
            <IdeaProjectField
              projects={ideaProjects}
              value={ideaProject}
              onChange={setIdeaProject}
            />
          </div>
        ) : null}
        {ideaMode && results.manual.includes("idea") ? (
          <div className="flex flex-col gap-1 pt-2">
            <IdeaSaveRow text={query} saving={ideaSaving} onSave={saveIdea} />
            {ideaFailed ? (
              <p role="alert" className="px-2 text-sm text-erreur">
                {t("quickAdd.error")}
              </p>
            ) : null}
          </div>
        ) : null}
        {ideaTooLong ? (
          <p data-testid="quick-add-idea-too-long" className="px-2 py-2 text-sm text-sourdine">
            {t("ideas.text.tooLong")}
          </p>
        ) : null}

        {results.local.length > 0 ? (
          <Group title={t("quickAdd.group.local")}>
            {results.local.map((match) => {
              if (match.kind === "souvenir") {
                const text = souvenirMatchText(match.souvenir, todayKey);
                const visual = manualVisual("souvenir");
                return (
                  <ResultRow
                    key={`souvenir:${match.souvenir.id}`}
                    title={text.title}
                    meta={text.meta}
                    leading={{ kind: "icon", ...visual }}
                    state="exists"
                    href={`/souvenirs/${match.souvenir.id}`}
                    onNavigate={onClose}
                    dataAttributes={{ "data-local": "souvenir" }}
                  />
                );
              }
              const { item } = match;
              const text = itemMatchText(item);
              const visual = itemTypeVisual(item.type);
              const leading =
                item.type === "book" || item.type === "movie"
                  ? { kind: "cover" as const, domain: visual.domain, coverSrc: itemCoverSrc(item) }
                  : { kind: "icon" as const, ...visual };
              return (
                <ResultRow
                  key={`item:${item.id}`}
                  title={text.title}
                  meta={text.meta}
                  leading={leading}
                  state="exists"
                  href={`/items/${item.id}`}
                  onNavigate={onClose}
                  action={gotItAction(item)}
                  dataAttributes={{ "data-local": item.type }}
                />
              );
            })}
          </Group>
        ) : null}

        {bookHits.length > 0 ? (
          <Group title={t("quickAdd.group.books")}>{bookHits.map(renderHit)}</Group>
        ) : null}
        {movieHits.length > 0 ? (
          <Group title={t("quickAdd.group.movies")}>{movieHits.map(renderHit)}</Group>
        ) : null}
        {musicHits.length > 0 ? (
          <Group title={t("quickAdd.group.music")}>{musicHits.map(renderHit)}</Group>
        ) : null}
        {line !== null ? <CatalogLine>{line}</CatalogLine> : null}

        {results.manual.length > 0 && !ideaMode ? (
          <Group title={t("quickAdd.group.other")}>
            {results.manual.map((kind) => {
              const key = manualKey(kind);
              if (kind === "shopping") {
                return (
                  <ShoppingQuantityRow
                    key={key}
                    preview={shoppingPreview}
                    // − / + and the units only under « Courses » (decision 21).
                    controls={activeChip === "shopping"}
                    state={rowState(rows[key])}
                    onAdd={() => addManual("shopping")}
                    onQuantityChange={pinShoppingQuantity}
                    fieldRef={inputRef}
                  >
                    {rowExtras(key, kind)}
                  </ShoppingQuantityRow>
                );
              }
              const text = manualRowText(kind, trimmed);
              return (
                <ResultRow
                  key={key}
                  title={text.title}
                  meta={text.meta}
                  leading={{ kind: "icon", ...manualVisual(kind) }}
                  state={rowState(rows[key])}
                  addLabel={addLabel(text.title)}
                  onAdd={() => addManual(kind)}
                  dataAttributes={{ "data-manual": kind }}
                >
                  {rowExtras(key, kind)}
                </ResultRow>
              );
            })}
          </Group>
        ) : null}
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </Sheet>
  );
}
