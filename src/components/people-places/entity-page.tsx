"use client";

import { Ellipsis, Merge, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import type { LinkCandidate } from "@/application/links/link-search";
import type { LinkedEntry } from "@/application/links/link-view";
import { personGroups, placeGroups } from "@/application/people-places/person-groups";
import { getDirectEdits, getPeoplePlacesUseCases } from "@/composition/client";
import { DetailBackLink } from "@/components/DetailBackLink";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { GoneRestore, useWordsLeft } from "@/components/direct-edit/gone-restore";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { createDirectLinkPicks } from "@/components/links/direct-links";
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
import { EntityTile } from "./entity-tile";
import { clearMergeFlash, MERGE_FLASH_MS, peekMergeFlash } from "./merge-flash";
import { MergeSheet } from "./merge-sheet";
import { useEntity } from "./use-entities";

const ROW =
  "-mx-2 grid min-h-14 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-3 rounded-control px-2 py-2";
const MAIN = "mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8";

/** « depuis le 8 nov. » under a book lent to this person. */
function sinceLine(entry: LinkedEntry): string | null {
  if (entry.role !== "loaned_to" || !entry.since) return null;
  return t("people.since", { date: formatCalendarDateFr(entry.since, localCalendarDate()) });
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

type Overlay = "menu" | "picker" | "merge" | null;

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
 * A person's or a place's page (017 ui-routes, FR-011, FR-012): initials or pin, name, « un mot »,
 * both edited where they are read (028), then everything linked to it, grouped by what the link
 * means, and « Relier à… » to souvenirs and items (written on their owner, data-model § Canonical
 * owner). Works offline.
 */
export function EntityPage({ config, id }: { config: EntityConfig; id: string }) {
  return (
    <DirectEditScope key={id} owner={{ kind: config.kind, id }}>
      <EntityView config={config} id={id} />
    </DirectEditScope>
  );
}

function EntityView({ config, id }: { config: EntityConfig; id: string }) {
  const { openField } = useDirectEdit();
  const state = useEntity(config, id);
  const [removedHere, setRemovedHere] = useState(false);
  const lastLive = useRef<NamedEntity | null>(null);
  const live = state.state === "found" && state.entity.deletedAt === null ? state.entity : null;
  if (live !== null) lastLive.current = live;

  if (state.state === "loading") return <main className="p-4" aria-busy="true" />;

  // Deleted or merged elsewhere while a text is open: the typing goes on, and leaving it says so.
  const shown = live ?? (openField !== null && !removedHere ? lastLive.current : null);
  if (shown !== null)
    return <LiveEntity config={config} entity={shown} onRemoved={setRemovedHere} />;
  if (state.state === "merged")
    return <MergedEntity config={config} id={id} survivor={state.survivor} />;
  return (
    <GoneEntity
      config={config}
      id={id}
      exists={state.state === "found"}
      removedElsewhere={!removedHere && lastLive.current !== null}
    />
  );
}

/**
 * A merged person's old links and bookmarks lead to the survivor (017 FR-015), unless words typed
 * here before the merge arrived are still waiting: « Restaurer » brings this person back with them.
 */
function MergedEntity({
  config,
  id,
  survivor,
}: {
  config: EntityConfig;
  id: string;
  survivor: NamedEntity;
}) {
  const router = useRouter();
  const wordsLeft = useWordsLeft({ kind: config.kind, id });
  const [mergedHere] = useState(() => peekMergeFlash(survivor.id) !== null);
  const leads = mergedHere || wordsLeft === false;
  const href = config.href(survivor.id);
  useEffect(() => {
    if (leads) router.replace(href);
  }, [leads, href, router]);

  if (leads || wordsLeft === null) return <main className="p-4" aria-busy="true" />;
  return (
    <Gone config={config} message={t("people.mergedInto", { name: survivor.name })}>
      <GoneRestore owner={{ kind: config.kind, id }} />
      <Link href={href} className={buttonClasses({ variant: "secondary" })}>
        {t("edit.openPage")}
      </Link>
    </Gone>
  );
}

/**
 * Deleted, or never there. « Restaurer » shows when it was deleted from somewhere else, or when
 * words were left in it (028 US4); after « Supprimer » here, the toast has « Annuler ».
 */
function GoneEntity({
  config,
  id,
  exists,
  removedElsewhere,
}: {
  config: EntityConfig;
  id: string;
  exists: boolean;
  removedElsewhere: boolean;
}) {
  const wordsLeft = useWordsLeft({ kind: config.kind, id });
  const restorable = exists && (removedElsewhere || wordsLeft === true);
  return (
    <Gone config={config} message={t(restorable ? "edit.gone" : config.notFoundKey)}>
      {restorable ? <GoneRestore owner={{ kind: config.kind, id }} /> : null}
      <Link href={config.listHref} className={buttonClasses({ variant: "secondary" })}>
        {t(config.titleKey)}
      </Link>
    </Gone>
  );
}

function Gone({
  config,
  message,
  children,
}: {
  config: EntityConfig;
  message: string;
  children: ReactNode;
}) {
  return (
    <main className={MAIN}>
      <DetailBackLink href={config.listHref} label={t(config.titleKey)} />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p
          role="status"
          className="max-w-full wrap-anywhere text-sourdine"
          data-testid={`${config.testId}-gone`}
        >
          {message}
        </p>
        {children}
      </div>
    </main>
  );
}

function LiveEntity({
  config,
  entity,
  onRemoved,
}: {
  config: EntityConfig;
  entity: NamedEntity;
  onRemoved(removed: boolean): void;
}) {
  const router = useRouter();
  const { owner, open, apply, show } = useDirectEdit();
  const { kind } = config;
  const { id, name, note } = entity;
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [initial, setInitial] = useState<LinkCandidate[]>([]);
  const [mergeCandidates, setMergeCandidates] = useState<NamedEntity[]>([]);
  const [removeFailed, setRemoveFailed] = useState(false);
  const { groups } = useLinked({ kind, id });
  const flash = useMergeFlash(id);
  const [picks] = useState(() =>
    createDirectLinkPicks({
      target: { kind, id },
      apply,
      show: (undo) => show(undo, t("edit.saved.links")),
    }),
  );

  const sections =
    groups === null ? null : kind === "person" ? personGroups(groups) : placeGroups(groups);
  const entries = sections?.flatMap((section) => section.entries) ?? [];
  const linkedOf = (linkedKind: "souvenir" | "item"): LinkCandidate[] => {
    const seen = new Set<string>();
    return entries.flatMap((entry) => {
      if (entry.ref.kind !== linkedKind || seen.has(entry.ref.id)) return [];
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

  async function remove() {
    onRemoved(true);
    setRemoveFailed(false);
    try {
      show(await (await getDirectEdits()).remove(owner), t(config.deletedKey, { name }));
      router.push(config.listHref);
    } catch (error) {
      onRemoved(false);
      setRemoveFailed(!(error instanceof EditTargetGoneError));
    }
    setOverlay(null);
  }

  async function openMerge() {
    setMergeCandidates(await config.useCases(await getPeoplePlacesUseCases()).list());
    setOverlay("merge");
  }

  const openPicker = () => {
    const linked = [...linkedOf("souvenir"), ...linkedOf("item")];
    picks.opened(linked);
    setInitial(linked);
    setOverlay("picker");
  };

  return (
    <main className={MAIN} data-editing="direct" data-testid={`${config.testId}-page`}>
      <div className="flex items-center justify-between gap-3">
        <DetailBackLink href={config.listHref} label={t(config.titleKey)} />
        <IconButton
          label={t("people.menu")}
          icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
          onClick={() => setOverlay("menu")}
          data-testid={`${config.testId}-menu`}
        />
      </div>

      {/* At 200 % text on a 320 px screen, the words go under the tile. With a keyboard, « Modifier
          le nom » shows above the name: it has room under « ⋯ ». */}
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2 [@media(hover:hover)]:pt-6">
        <EntityTile kind={kind} name={name} size="lg" />
        <div className="flex min-w-[min(12rem,100%)] flex-1 flex-col">
          <DirectText
            field="name"
            name={t("edit.name.name")}
            as="h1"
            value={name}
            rules={TEXT_RULES[kind].name!}
            className="text-2xl leading-[1.1] font-extrabold tracking-[-0.01em]"
            edit={(value) => ({ owner: { kind, id }, change: () => ({ name: value ?? "" }) })}
            messages={{
              changed: t("edit.saved.name"),
              blank: t("edit.nameBack"),
              tooLong: t(config.nameTooLongKey),
            }}
            frame={(words) => <div data-testid={`${config.testId}-name-title`}>{words}</div>}
          />
          <UnfinishedOffer field="name" />
          <DirectText
            field="note"
            name={t("edit.name.note")}
            value={note}
            rules={TEXT_RULES[kind].note!}
            className="font-voice text-[1.0625rem] leading-[1.4] italic"
            placeholder={t(config.notePlaceholderKey)}
            edit={(value) => ({ owner: { kind, id }, change: () => ({ note: value }) })}
            messages={{
              changed: t("edit.saved.note"),
              added: t("edit.added.note"),
              removed: t("edit.removed.note"),
              tooLong: t("people.error.note_too_long"),
            }}
            frame={(words) => <div data-testid={`${config.testId}-note-text`}>{words}</div>}
          />
          <UnfinishedOffer field="note" />
          <div className="pt-2 empty:hidden">
            <AddLine
              fields={
                note === null
                  ? [
                      {
                        field: "note",
                        label: t("people.field.note"),
                        name: t("edit.addName.note"),
                        onOpen: () => open("note"),
                      },
                    ]
                  : []
              }
            />
          </div>
        </div>
      </header>

      <EditHint />

      {sections === null ? (
        <div aria-busy="true" className="min-h-24" />
      ) : sections.length === 0 ? (
        <p className="wrap-anywhere text-sourdine" data-testid={`${config.testId}-empty`}>
          {t(config.pageEmptyKey, { name })}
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

      {groups !== null ? (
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
      {removeFailed ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}

      <LinkPicker
        open={overlay === "picker"}
        onClose={() => setOverlay(null)}
        kinds={["souvenir", "item"]}
        initialSelection={initial}
        live={{ onPick: picks.pick, onClosed: picks.closed }}
      />

      <Sheet
        open={overlay === "menu"}
        onClose={() => setOverlay(null)}
        title={name}
        testId={`${config.testId}-menu-sheet`}
      >
        <ul className="flex flex-col pb-2">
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
              onClick={() => void remove()}
              data-testid={`${config.testId}-menu-delete`}
            >
              <Trash2 className="size-5 text-sourdine" strokeWidth={1.75} aria-hidden />
              {t("people.menu.delete")}
            </button>
          </li>
        </ul>
      </Sheet>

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
