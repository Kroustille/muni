"use client";

import Link from "next/link";
import { Heart } from "lucide-react";
import { useState } from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { AddLine, type AddField } from "@/components/direct-edit/add-line";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { FieldRead } from "@/components/direct-edit/field-read";
import { GoneRestore, useWordsLeft } from "@/components/direct-edit/gone-restore";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { DetailBackLink } from "@/components/DetailBackLink";
import { buttonClasses } from "@/components/ui/button-styles";
import { IconButton } from "@/components/ui/IconButton";
import { useUndoDelete } from "@/components/UndoToast";
import { getDirectEdits } from "@/composition/client";
import type { Souvenir } from "@/domain/souvenir";
import { t } from "@/i18n";

import { PlaceChip } from "./souvenir-chips";
import { souvenirEdit } from "./souvenir-edits";
import { SouvenirEntityRow, type EntityField } from "./souvenir-entity-row";
import { souvenirDetailDate } from "./souvenir-format";
import { SouvenirLinkedCard } from "./souvenir-linked-card";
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
  const stored = useLiveSouvenirs(
    async (useCases) => (await useCases.getSouvenir(id, { includeDeleted: true })) ?? null,
    [id],
  );
  const { shown, removedHere, removedElsewhere, setRemovedHere } = useLastLive(stored);

  if (stored === undefined) return <main className="p-4" aria-busy="true" />;
  if (shown !== null) return <LiveSouvenir souvenir={shown} onRemoved={setRemovedHere} />;
  return (
    <GoneSouvenir
      id={id}
      exists={stored !== null}
      removedHere={removedHere}
      removedElsewhere={removedElsewhere}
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

      <SouvenirLinkedCard
        owner="souvenir"
        links={links}
        // People and places have their own rows.
        shown={links.filter((link) => !isEntityLink(link))}
        resolved={resolved}
        edit={(change) => souvenirEdit(id, (current) => ({ links: change(current.links) }))}
      />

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
  const wordsLeft = useWordsLeft({ kind: "souvenir", id });
  const restorable = exists && (removedElsewhere || wordsLeft === true);

  return (
    <main className={MAIN}>
      <DetailBackLink href={LIST_HREF} label={t("memories.tab.list")} />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="souvenir-gone">
          {removedHere && toastVisible
            ? t("memories.detail.deleted")
            : t(restorable ? "edit.gone" : "memories.detail.notFound")}
        </p>
        {restorable ? <GoneRestore owner={{ kind: "souvenir", id }} /> : null}
        <Link href={LIST_HREF} className={buttonClasses({ variant: "secondary" })}>
          {t("memories.detail.backToList")}
        </Link>
      </div>
    </main>
  );
}
