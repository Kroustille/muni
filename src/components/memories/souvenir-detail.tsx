"use client";

import Link from "next/link";
import { Heart, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { AddLine, type AddField } from "@/components/direct-edit/add-line";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { FieldRead } from "@/components/direct-edit/field-read";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { DetailBackLink } from "@/components/DetailBackLink";
import { domainTint } from "@/components/list-type-visual";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { useUndoDelete } from "@/components/UndoToast";
import { getDirectEdits, getUnfinishedTexts } from "@/composition/client";
import type { Souvenir } from "@/domain/souvenir";
import { t } from "@/i18n";

import { PlaceChip } from "./souvenir-chips";
import { createLinkPicks, souvenirEdit } from "./souvenir-edits";
import { SouvenirEntityRow, type EntityField } from "./souvenir-entity-row";
import { linkHref, linkKey, linkTitle, linkVisual, souvenirDetailDate } from "./souvenir-format";
import { SOUVENIR_LINK_PICKER } from "./souvenir-link-picker-slot";
import { SouvenirMoodField } from "./souvenir-mood-field";
import { isEntityLink } from "./souvenir-sheet";
import { useLiveSouvenirs, useResolvedLinks } from "./use-souvenirs";

const LIST_HREF = "/souvenirs/liste";
const MAIN = "mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:pt-8";

/** A souvenir (`/souvenirs/[id]`): read, and edited where it is read (028). */
export function SouvenirDetail({ id }: { id: string }) {
  return (
    <DirectEditScope owner={{ kind: "souvenir", id }}>
      <SouvenirPage id={id} />
    </DirectEditScope>
  );
}

function SouvenirPage({ id }: { id: string }) {
  const { openField } = useDirectEdit();
  const stored = useLiveSouvenirs(
    async (useCases) => (await useCases.getSouvenir(id, { includeDeleted: true })) ?? null,
    [id],
  );
  const [removedHere, setRemovedHere] = useState(false);
  const lastLive = useRef<Souvenir | null>(null);
  if (stored && stored.deletedAt === null) lastLive.current = stored;

  if (stored === undefined) return <main className="p-4" aria-busy="true" />;

  const live = stored !== null && stored.deletedAt === null ? stored : null;
  // Deleted elsewhere while a text is open: the typing goes on, and leaving it says so.
  const shown = live ?? (openField !== null && !removedHere ? lastLive.current : null);
  if (shown !== null) return <LiveSouvenir souvenir={shown} onRemoved={setRemovedHere} />;
  return (
    <GoneSouvenir
      id={id}
      exists={stored !== null}
      removedHere={removedHere}
      removedElsewhere={!removedHere && lastLive.current !== null}
    />
  );
}

function LiveSouvenir({
  souvenir,
  onRemoved,
}: {
  souvenir: Souvenir;
  onRemoved(removed: boolean): void;
}) {
  const { owner, openField, open, save, show } = useDirectEdit();
  const [today] = useState(() => souvenirCalendarDay());
  const resolved = useResolvedLinks(souvenir.links);
  const [dating, setDating] = useState(false);
  const [picking, setPicking] = useState<EntityField | null>(null);
  const [removeFailed, setRemoveFailed] = useState(false);
  // The moods open where they were asked for: in the header, or above the « + » line (D15).
  const [moodBelow, setMoodBelow] = useState(false);
  if (moodBelow && openField !== "mood") setMoodBelow(false);

  const { id, title, body, mood, favourite, occurredOn, place, links } = souvenir;
  const moodAbove = !moodBelow && (mood !== null || openField === "mood");
  const moodField = <SouvenirMoodField souvenir={souvenir} />;

  const remove = async () => {
    onRemoved(true);
    setRemoveFailed(false);
    try {
      show(await (await getDirectEdits()).remove(owner), t("memories.deleted"));
    } catch (error) {
      onRemoved(false);
      setRemoveFailed(!(error instanceof EditTargetGoneError));
    }
  };

  const entityRow = (field: EntityField) => (
    <SouvenirEntityRow
      field={field}
      souvenir={souvenir}
      resolved={resolved}
      picking={picking === field}
      onPick={() => setPicking(field)}
      onClose={() => setPicking(null)}
    />
  );

  const empty: AddField[] = [
    ...(body === null ? [addField("body", () => open("body"))] : []),
    ...(mood === null
      ? [
          addField("mood", () => {
            setMoodBelow(true);
            open("mood");
          }),
        ]
      : []),
    ...(links.some(({ kind }) => kind === "person")
      ? []
      : [addField("with", () => setPicking("with"))]),
    ...(links.some(({ kind }) => kind === "place")
      ? []
      : [addField("where", () => setPicking("where"))]),
  ];

  return (
    <main className={MAIN} data-editing="direct">
      <div className="flex items-center justify-between">
        <DetailBackLink href={LIST_HREF} label={t("memories.tab.list")} />
        <IconButton
          label={t("memories.field.favourite")}
          icon={
            <Heart
              className={`size-6 ${favourite ? "fill-current text-aube-vif" : ""}`}
              strokeWidth={1.75}
            />
          }
          aria-pressed={favourite}
          onClick={() =>
            void save(
              souvenirEdit(id, () => ({ favourite: !favourite })),
              t(favourite ? "edit.removed.favourite" : "edit.added.favourite"),
            )
          }
          // At 200 % text on a 320 px screen, it still fits beside the way back.
          className="-mr-2 w-auto! min-w-[44px] px-1"
          data-field="favourite"
          data-pattern="toggle"
          data-testid="souvenir-favourite"
        />
      </div>

      <header className="flex flex-col">
        <FieldRead
          field="date"
          pattern="date"
          name={t("edit.name.date")}
          value={souvenirDetailDate(occurredOn, today)}
          onOpen={() => setDating(true)}
        >
          <p
            className="surtitre"
            style={{ color: "var(--aube-texte)" }}
            data-testid="souvenir-date"
          >
            {souvenirDetailDate(occurredOn, today)}
          </p>
        </FieldRead>
        <DirectText
          field="title"
          name={t("edit.name.title")}
          as="h1"
          value={title}
          rules={TEXT_RULES.souvenir.title!}
          className="text-2xl leading-[1.1] tracking-[-0.01em]"
          edit={(value) => souvenirEdit(id, () => ({ title: value ?? "" }))}
          messages={{
            changed: t("edit.saved.title"),
            tooLong: t("memories.error.titleTooLong"),
          }}
        />
        <UnfinishedOffer field="title" />
        {moodAbove || place ? (
          <div
            className={`flex flex-wrap items-center gap-x-1.5 ${openField === "mood" ? "pt-2" : ""}`}
          >
            {moodAbove ? moodField : null}
            {place ? <PlaceChip place={place} /> : null}
          </div>
        ) : null}
      </header>

      <EditHint />

      <DirectText
        field="body"
        name={t("edit.name.body")}
        value={body}
        rules={TEXT_RULES.souvenir.body!}
        className="font-voice text-[1.0625rem] leading-[1.45]"
        placeholder={t("memories.field.bodyPlaceholder")}
        edit={(value) => souvenirEdit(id, () => ({ body: value }))}
        messages={{
          changed: t("edit.saved.body"),
          added: t("edit.added.body"),
          removed: t("edit.removed.body"),
          tooLong: t("memories.error.bodyTooLong"),
        }}
        frame={(text) => (
          <div className="border-l-3 border-souvenir pl-3" data-testid="souvenir-body">
            {text}
          </div>
        )}
      />
      <UnfinishedOffer field="body" />

      {entityRow("with")}
      {entityRow("where")}

      {moodBelow ? moodField : null}
      <AddLine fields={empty} />

      <LinkedCard souvenir={souvenir} resolved={resolved} />

      <div className="flex flex-wrap items-center gap-x-2">
        <button
          type="button"
          onClick={() => void remove()}
          className="-ml-3 min-h-11 rounded-control px-3 font-semibold text-sourdine hover:bg-brume hover:text-encre"
          data-testid="souvenir-delete"
        >
          {t("action.delete")}
        </button>
        {removeFailed ? (
          <p role="alert" className="text-sm font-medium text-erreur">
            {t("edit.failed")}
          </p>
        ) : null}
      </div>

      <DateSheet
        open={dating}
        onClose={() => setDating(false)}
        title={t("edit.label.date")}
        value={occurredOn}
        today={today}
        chips={["today", "yesterday"]}
        onPick={(day) =>
          void save(
            souvenirEdit(id, () => ({ occurredOn: day })),
            t("edit.saved.date"),
          )
        }
      />
    </main>
  );
}

const addField = (field: "body" | "mood" | EntityField, onOpen: () => void): AddField => ({
  field,
  label: t(`edit.label.${field}`),
  name: t(`edit.addName.${field}`),
  onOpen,
});

/** « Liés »: items, workouts, plants and projects; people and places have their own rows. */
function LinkedCard({
  souvenir,
  resolved,
}: {
  souvenir: Souvenir;
  resolved: ReadonlyMap<string, ResolvedSouvenirLink>;
}) {
  const { apply, show, save } = useDirectEdit();
  const { id, links } = souvenir;
  const [picks] = useState(() =>
    createLinkPicks({ souvenirId: id, apply, show, say: () => t("edit.saved.links") }),
  );
  const rows = links
    .filter((link) => !isEntityLink(link))
    .flatMap((link) => resolved.get(linkKey(link)) ?? []);

  return (
    <Card as="section" aria-labelledby="souvenir-linked" data-testid="souvenir-linked">
      <h2 id="souvenir-linked" className="mb-1 text-base">
        {t("memories.field.links")}
      </h2>
      <ul className="flex flex-col">
        {rows.map((row) => (
          <LinkedRow
            key={linkKey(row.link)}
            resolved={row}
            onRemove={() =>
              void save(
                souvenirEdit(id, (current) => ({
                  links: current.links.filter((link) => linkKey(link) !== linkKey(row.link)),
                })),
                t("edit.removed.link"),
              )
            }
          />
        ))}
      </ul>
      {SOUVENIR_LINK_PICKER?.({
        links,
        live: { onPick: (change) => picks.pick(change), onClosed: picks.closed },
      })}
    </Card>
  );
}

function LinkedRow({
  resolved,
  onRemove,
}: {
  resolved: ResolvedSouvenirLink;
  onRemove: () => void;
}) {
  const title = linkTitle(resolved);
  if (resolved.state === "missing") {
    return (
      <li className="flex min-h-14 items-center gap-3" data-testid="souvenir-linked-row">
        <span aria-hidden className="size-9 shrink-0 rounded-[10px] bg-brume" />
        <span className="min-w-0 flex-1 text-sourdine">{title}</span>
        <IconButton
          label={t("memories.links.remove", { title })}
          icon={<X className="size-5" strokeWidth={2} />}
          onClick={onRemove}
        />
      </li>
    );
  }
  const visual = linkVisual(resolved.targetType);
  const Icon = visual.icon;
  return (
    <li data-testid="souvenir-linked-row">
      <Link
        href={linkHref(resolved.link)}
        className="-mx-2 flex min-h-14 items-center gap-3 rounded-control px-2 hover:bg-brume"
      >
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-[10px] text-encre"
          style={{ backgroundColor: domainTint(visual.domain, 18) }}
        >
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold">{title}</span>
          <span className="text-[13px] font-medium text-sourdine">{visual.kindLabel}</span>
        </span>
      </Link>
    </li>
  );
}

/**
 * Deleted, or never there. « Restaurer » shows when it was deleted from somewhere else, or when
 * words were left in it (028 US4); after « Supprimer » here, the toast has « Annuler ».
 */
function GoneSouvenir({
  id,
  exists,
  removedHere,
  removedElsewhere,
}: {
  id: string;
  exists: boolean;
  removedHere: boolean;
  removedElsewhere: boolean;
}) {
  const { toastVisible } = useUndoDelete();
  const wordsLeft = useWordsLeft(id);
  const [failed, setFailed] = useState(false);
  const restorable = exists && (removedElsewhere || wordsLeft);

  const restore = async () => {
    setFailed(false);
    try {
      await (await getDirectEdits()).undo([{ kind: "restore", owner: { kind: "souvenir", id } }]);
    } catch {
      setFailed(true);
    }
  };

  return (
    <main className={MAIN}>
      <DetailBackLink href={LIST_HREF} label={t("memories.tab.list")} />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="souvenir-gone">
          {removedHere && toastVisible
            ? t("memories.detail.deleted")
            : t(restorable ? "edit.gone" : "memories.detail.notFound")}
        </p>
        {restorable ? (
          <Button
            variant="secondary"
            onClick={() => void restore()}
            data-testid="edit-gone-restore"
          >
            {t("edit.gone.restore")}
          </Button>
        ) : null}
        {failed ? (
          <p role="alert" className="text-sm font-medium text-erreur">
            {t("edit.failed")}
          </p>
        ) : null}
        <Link href={LIST_HREF} className={buttonClasses({ variant: "secondary" })}>
          {t("memories.detail.backToList")}
        </Link>
      </div>
    </main>
  );
}

/** Words typed in this souvenir are still on the device. */
function useWordsLeft(id: string): boolean {
  const [left, setLeft] = useState(false);
  useEffect(() => {
    let gone = false;
    void getUnfinishedTexts()
      .leftovers()
      .then((copies) => {
        if (!gone)
          setLeft(copies.some(({ owner }) => owner.kind === "souvenir" && owner.id === id));
      });
    return () => {
      gone = true;
    };
  }, [id]);
  return left;
}
