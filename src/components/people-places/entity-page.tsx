"use client";

import { Ellipsis, Merge, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { LinkCandidate } from "@/application/links/link-search";
import type { LinkedEntry } from "@/application/links/link-view";
import { personGroups, placeGroups } from "@/application/people-places/person-groups";
import { getPeoplePlacesUseCases } from "@/composition/client";
import { DetailBackLink } from "@/components/DetailBackLink";
import { useUndoDelete } from "@/components/UndoToast";
import { LinkPicker } from "@/components/links/link-picker";
import { hrefForRef } from "@/components/links/link-visual";
import { LinkedRowContent } from "@/components/links/linked-row";
import { useLinked } from "@/components/links/use-linked";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import { Toast } from "@/components/ui/Toast";
import type { NamedEntity } from "@/domain/named-entity";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import type { EntityConfig } from "./entity-config";
import { EntitySheet } from "./entity-sheet";
import { EntityTile } from "./entity-tile";
import { clearMergeFlash, MERGE_FLASH_MS, peekMergeFlash } from "./merge-flash";
import { MergeSheet } from "./merge-sheet";
import { useEntity } from "./use-entities";

const ROW =
  "-mx-2 grid min-h-14 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-3 rounded-control px-2 py-2";
const QUIET_LINK =
  "inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-plume hover:bg-plume-pale";

/** « depuis le 8 nov. » under a book lent to this person. */
function sinceLine(entry: LinkedEntry): string | null {
  if (entry.role !== "loaned_to" || !entry.since) return null;
  return t("people.since").replace(
    "{date}",
    formatCalendarDateFr(entry.since, localCalendarDate()),
  );
}

function EntryRow({ entry }: { entry: LinkedEntry }) {
  const detail = sinceLine(entry);
  if (entry.summary === null || entry.summary.deleted) {
    return (
      <div className={ROW} data-testid="linked-row-missing">
        <LinkedRowContent kind={entry.ref.kind} summary={entry.summary} detail={detail} />
      </div>
    );
  }
  return (
    <Link href={hrefForRef(entry.ref)} className={`${ROW} hover:bg-brume`} data-testid="linked-row">
      <LinkedRowContent kind={entry.ref.kind} summary={entry.summary} detail={detail} />
    </Link>
  );
}

type Overlay = "menu" | "edit" | "note" | "picker" | "merge" | null;

const MENU_ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left font-semibold hover:bg-brume";

/** « Fusion faite : tout est maintenant sur Camille. », once, when a merge lands here. */
function useMergeFlash(id: string): string | null {
  const [flash, setFlash] = useState<string | null>(() => peekMergeFlash(id));
  useEffect(() => {
    if (flash === null) return;
    const timer = window.setTimeout(() => {
      clearMergeFlash();
      setFlash(null);
    }, MERGE_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [flash]);
  return flash;
}

/**
 * A person's or a place's page (017 ui-routes, FR-011, FR-012): initials or pin, name, note, then
 * everything linked to it, grouped by what the link means, and « Relier à… » to souvenirs and
 * items (written on their owner, data-model § Canonical owner). Works offline.
 */
export function EntityPage({ config, id }: { config: EntityConfig; id: string }) {
  const router = useRouter();
  const state = useEntity(config, id);
  const { showUndo } = useUndoDelete();
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [initial, setInitial] = useState<LinkCandidate[]>([]);
  const [mergeCandidates, setMergeCandidates] = useState<NamedEntity[]>([]);
  const { groups, peopleActions = null } = useLinked({ kind: config.kind, id });
  const flash = useMergeFlash(id);

  // A merged person's old links and bookmarks lead to the survivor (FR-015).
  const survivorId = state.state === "merged" ? state.survivorId : null;
  useEffect(() => {
    if (survivorId !== null) router.replace(config.href(survivorId));
  }, [survivorId, router, config]);

  const back = <DetailBackLink href={config.listHref} label={t(config.titleKey)} />;
  if (state.state === "loading" || state.state === "merged") {
    return <main className="p-4" aria-busy="true" />;
  }
  if (state.state === "missing" || state.entity.deletedAt !== null) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:pt-8">
        {back}
        <div className="flex flex-col items-center gap-4 py-12 text-center">
          <p role="status" className="text-sourdine" data-testid={`${config.testId}-gone`}>
            {t(config.notFoundKey)}
          </p>
          <Link href={config.listHref} className={buttonClasses({ variant: "secondary" })}>
            {t(config.titleKey)}
          </Link>
        </div>
      </main>
    );
  }

  const entity = state.entity;
  const sections =
    groups === null ? null : config.kind === "person" ? personGroups(groups) : placeGroups(groups);
  const entries = sections?.flatMap((section) => section.entries) ?? [];
  const linkedOf = (kind: "souvenir" | "item"): LinkCandidate[] => {
    const seen = new Set<string>();
    return entries.flatMap((entry) => {
      if (entry.ref.kind !== kind || seen.has(entry.ref.id)) return [];
      seen.add(entry.ref.id);
      return [
        {
          ref: entry.ref,
          summary: entry.summary ?? {
            title: t("links.missing"),
            date: null,
            excerpt: null,
            itemType: null,
          },
        },
      ];
    });
  };

  async function remove(target: NamedEntity) {
    const useCases = config.useCases(await getPeoplePlacesUseCases());
    await useCases.remove(target.id);
    setOverlay(null);
    showUndo({
      message: t(config.deletedKey).replace("{name}", target.name),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        await useCases.restore(target.id);
      },
    });
    router.push(config.listHref);
  }

  async function openMerge() {
    setMergeCandidates(await config.useCases(await getPeoplePlacesUseCases()).list());
    setOverlay("merge");
  }

  const openPicker = () => {
    setInitial([...linkedOf("souvenir"), ...linkedOf("item")]);
    setOverlay("picker");
  };

  return (
    <main
      className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8"
      data-testid={`${config.testId}-page`}
    >
      <div className="flex items-center justify-between gap-3">
        {back}
        <IconButton
          label={t("people.menu")}
          icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
          onClick={() => setOverlay("menu")}
          data-testid={`${config.testId}-menu`}
        />
      </div>

      <header className="flex items-start gap-4">
        <EntityTile kind={config.kind} name={entity.name} size="lg" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1
            className="text-2xl leading-[1.1] font-extrabold tracking-[-0.01em] break-words"
            data-testid={`${config.testId}-name-title`}
          >
            {entity.name}
          </h1>
          {entity.note !== null ? (
            <button
              type="button"
              onClick={() => setOverlay("note")}
              className="-ml-2 rounded-control px-2 py-1 text-left font-voice text-[1.0625rem] leading-[1.4] break-words whitespace-pre-line italic hover:bg-brume"
              data-testid={`${config.testId}-note-text`}
            >
              {entity.note}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setOverlay("note")}
              className={`${QUIET_LINK} -ml-2 w-fit`}
              data-testid={`${config.testId}-add-note`}
            >
              {t("people.addNote")}
            </button>
          )}
        </div>
      </header>

      {sections === null ? (
        <div aria-busy="true" className="min-h-24" />
      ) : sections.length === 0 ? (
        <p className="text-sourdine" data-testid={`${config.testId}-empty`}>
          {t(config.pageEmptyKey).replace("{name}", entity.name)}
        </p>
      ) : (
        sections.map((section) => {
          const labelKey = config.groupKeys[section.id];
          if (labelKey === undefined) return null;
          const headingId = `${config.testId}-group-${section.id}`;
          return (
            <section
              key={section.id}
              aria-labelledby={headingId}
              className="flex flex-col"
              data-testid={`${config.testId}-linked-${section.id}`}
            >
              <h2 id={headingId} className="mb-1 flex items-baseline gap-2 text-base">
                {t(labelKey)}
                <span className="text-sm font-semibold text-sourdine">
                  {section.entries.length}
                </span>
              </h2>
              <ul className="flex flex-col">
                {section.entries.map((entry) => (
                  <li
                    key={`${entry.ref.kind}:${entry.ref.id}:${entry.role ?? "linked"}`}
                    className="border-t border-trait first:border-t-0"
                  >
                    <EntryRow entry={entry} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      {peopleActions !== null ? (
        <div>
          <Button
            variant="quiet"
            size="sm"
            onClick={openPicker}
            data-testid={`${config.testId}-link-picker`}
          >
            <Plus className="size-4" strokeWidth={2} aria-hidden />
            {t("links.link")}
          </Button>
        </div>
      ) : null}

      {peopleActions !== null ? (
        <LinkPicker
          open={overlay === "picker"}
          onClose={() => setOverlay(null)}
          kinds={["souvenir", "item"]}
          initialSelection={initial}
          onDone={async (selection) => {
            const ref = { kind: config.kind, id: entity.id };
            const idsOf = (list: readonly LinkCandidate[], kind: "souvenir" | "item") =>
              list.filter((candidate) => candidate.ref.kind === kind).map((c) => c.ref.id);
            await peopleActions.applyEntitySouvenirs(
              ref,
              idsOf(initial, "souvenir"),
              idsOf(selection, "souvenir"),
            );
            await peopleActions.applyEntityItems(
              ref,
              idsOf(initial, "item"),
              idsOf(selection, "item"),
            );
          }}
        />
      ) : null}

      <Sheet
        open={overlay === "menu"}
        onClose={() => setOverlay(null)}
        title={entity.name}
        testId={`${config.testId}-menu-sheet`}
      >
        <ul className="flex flex-col pb-2">
          <li>
            <button
              type="button"
              className={MENU_ROW}
              onClick={() => setOverlay("edit")}
              data-testid={`${config.testId}-menu-edit`}
            >
              <Pencil className="size-5 text-sourdine" strokeWidth={1.75} aria-hidden />
              {t("people.menu.edit")}
            </button>
          </li>
          <li>
            <button
              type="button"
              className={MENU_ROW}
              onClick={() => void openMerge()}
              data-testid={`${config.testId}-menu-merge`}
            >
              <Merge className="size-5 text-sourdine" strokeWidth={1.75} aria-hidden />
              {t("people.menu.merge")}
            </button>
          </li>
          <li>
            <button
              type="button"
              className={MENU_ROW}
              onClick={() => void remove(entity)}
              data-testid={`${config.testId}-menu-delete`}
            >
              <Trash2 className="size-5 text-sourdine" strokeWidth={1.75} aria-hidden />
              {t("people.menu.delete")}
            </button>
          </li>
        </ul>
      </Sheet>

      <EntitySheet
        config={config}
        open={overlay === "edit" || overlay === "note"}
        entity={entity}
        focusNote={overlay === "note"}
        onClose={() => setOverlay(null)}
      />

      <MergeSheet
        config={config}
        source={overlay === "merge" ? entity : null}
        candidates={mergeCandidates}
        onClose={() => setOverlay(null)}
        onMerged={(target) => {
          setOverlay(null);
          router.push(config.href(target.id));
        }}
      />

      {flash !== null ? <Toast message={flash} /> : null}
    </main>
  );
}
