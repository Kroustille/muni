"use client";

import { Sprout } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError, type FieldEdit } from "@/application/direct-edit/types";
import type { ManualAchievementPatch } from "@/application/memories-growth/achievement-use-cases";
import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { AddLine } from "@/components/direct-edit/add-line";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { FieldRead } from "@/components/direct-edit/field-read";
import { GoneRestore, useWordsLeft } from "@/components/direct-edit/gone-restore";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { DetailBackLink } from "@/components/DetailBackLink";
import { souvenirDetailDate } from "@/components/memories/souvenir-format";
import { SouvenirLinkedCard } from "@/components/memories/souvenir-linked-card";
import { useResolvedLinks } from "@/components/memories/use-souvenirs";
import { buttonClasses } from "@/components/ui/button-styles";
import { useUndoDelete } from "@/components/UndoToast";
import { getDirectEdits } from "@/composition/client";
import type { Achievement } from "@/domain/achievement";
import { t } from "@/i18n";
import { ACHIEVEMENTS_HREF, achievementOriginLabel } from "./achievement-format";
import { useLiveAchievements } from "./achievement-live";

const MAIN = "mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8";
/** Souvenirs and réalisations wear the aube motif reserved for moments (design spec § 7). */
const MOMENT =
  "rounded-[1.125rem] border border-[color-mix(in_srgb,var(--aube)_40%,var(--trait))] bg-[linear-gradient(160deg,var(--aube-pale),var(--carte)_75%)]";
const TITLE = "text-2xl leading-[1.1] tracking-[-0.01em]";
const BODY = "font-voice text-[1.0625rem] leading-[1.45]";
const BODY_FRAME = "border-l-3 border-souvenir pl-3";

/** `change` may run twice: a pure function. */
const achievementEdit = (
  id: string,
  change: (current: Achievement) => ManualAchievementPatch,
): FieldEdit => ({ owner: { kind: "achievement", id }, change });

/**
 * A réalisation (`/progression/realisations/[id]`, 015 T1563): the day, the title, what earned it.
 * One the owner wrote is edited where it is read (028); Muni's own stay as they are. Both can be
 * deleted, and an auto one is never earned again.
 */
export function AchievementDetail({ id }: { id: string }) {
  return (
    <DirectEditScope owner={{ kind: "achievement", id }}>
      <AchievementPage id={id} />
    </DirectEditScope>
  );
}

function AchievementPage({ id }: { id: string }) {
  const stored = useLiveAchievements(
    async (useCases) => (await useCases.getAchievement(id, { includeDeleted: true })) ?? null,
    [id],
  );
  const { shown, removedHere, removedElsewhere, setRemovedHere } = useLastLive(stored);

  if (stored === undefined) return <main className="p-4" aria-busy="true" />;
  if (shown === null) {
    return (
      <GoneAchievement
        id={id}
        exists={stored !== null}
        removedHere={removedHere}
        removedElsewhere={removedElsewhere}
      />
    );
  }
  const Page = shown.origin === "manual" ? OwnAchievement : EarnedAchievement;
  return <Page achievement={shown} onRemoved={setRemovedHere} />;
}

type PageProps = { achievement: Achievement; onRemoved(removed: boolean): void };

function Back() {
  return <DetailBackLink href={ACHIEVEMENTS_HREF} label={t("progression.tab.achievements")} />;
}

function Header({
  achievement,
  origin,
  children,
}: {
  achievement: Achievement;
  /** Who noted it. */
  origin: string;
  /** Its day, then its title. */
  children: ReactNode;
}) {
  return (
    <header
      className={`flex flex-wrap items-start gap-3 p-4 text-encre ${MOMENT}`}
      data-testid="achievement-header"
      data-origin={achievement.origin}
    >
      <span
        aria-hidden
        className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-carte text-aube-texte"
      >
        <Sprout className="size-6" strokeWidth={1.75} />
      </span>
      {/* At 200 % text on a 320 px screen, the words take the whole width, under the icon. */}
      <div className="flex min-w-0 flex-1 basis-48 flex-col">
        {children}
        <span className="pt-1.5 text-sm text-sourdine" data-testid="achievement-origin">
          {origin}
        </span>
      </div>
    </header>
  );
}

function Day({ day, today }: { day: string; today: string }) {
  return (
    <span
      className="surtitre"
      style={{ color: "var(--aube-texte)" }}
      data-testid="achievement-date"
    >
      {souvenirDetailDate(day, today)}
    </span>
  );
}

/** One Muni earned from what the owner notes: read only, but for « Supprimer ». */
function EarnedAchievement({ achievement, onRemoved }: PageProps) {
  const [today] = useState(() => souvenirCalendarDay());
  const { title, earnedOn, body, links } = achievement;
  const resolved = useResolvedLinks(links);

  return (
    <main className={MAIN}>
      <Back />
      <Header achievement={achievement} origin={t("progression.achievement.detail.auto")}>
        <Day day={earnedOn} today={today} />
        <h1 className={`${TITLE} pt-1.5 break-words`} data-testid="achievement-title">
          {title}
        </h1>
      </Header>
      {body ? (
        <p
          className={`${BODY} ${BODY_FRAME} break-words whitespace-pre-line`}
          data-testid="achievement-body"
        >
          {body}
        </p>
      ) : null}
      {links.length > 0 ? (
        <SouvenirLinkedCard owner="achievement" links={links} resolved={resolved} />
      ) : null}
      <RemoveButton onRemoved={onRemoved} />
    </main>
  );
}

/** One the owner wrote. */
function OwnAchievement({ achievement, onRemoved }: PageProps) {
  const { open, save } = useDirectEdit();
  const [today] = useState(() => souvenirCalendarDay());
  const [dating, setDating] = useState(false);
  const { id, title, earnedOn, body, links } = achievement;
  const resolved = useResolvedLinks(links);

  return (
    <main className={MAIN} data-editing="direct">
      <Back />
      <Header achievement={achievement} origin={achievementOriginLabel(achievement)}>
        <FieldRead
          field="date"
          pattern="date"
          name={t("edit.name.date")}
          value={souvenirDetailDate(earnedOn, today)}
          onOpen={() => setDating(true)}
        >
          <Day day={earnedOn} today={today} />
        </FieldRead>
        <DirectText
          field="title"
          name={t("edit.name.title")}
          as="h1"
          value={title}
          rules={TEXT_RULES.achievement.title!}
          className={TITLE}
          edit={(value) => achievementEdit(id, () => ({ title: value ?? "" }))}
          messages={{
            changed: t("edit.saved.title"),
            tooLong: t("progression.achievement.error.titleTooLong"),
          }}
        />
        <UnfinishedOffer field="title" />
      </Header>

      <EditHint />

      <DirectText
        field="body"
        name={t("edit.name.body")}
        value={body}
        rules={TEXT_RULES.achievement.body!}
        className={BODY}
        placeholder={t("progression.achievement.field.bodyPlaceholder")}
        edit={(value) => achievementEdit(id, () => ({ body: value }))}
        messages={{
          changed: t("edit.saved.body"),
          added: t("edit.added.body"),
          removed: t("edit.removed.body"),
          tooLong: t("progression.achievement.error.bodyTooLong"),
        }}
        frame={(text) => (
          <div className={BODY_FRAME} data-testid="achievement-body">
            {text}
          </div>
        )}
      />
      <UnfinishedOffer field="body" />

      <AddLine
        fields={
          body === null
            ? [
                {
                  field: "body",
                  label: t("edit.label.body"),
                  name: t("edit.addName.body"),
                  onOpen: () => open("body"),
                },
              ]
            : []
        }
      />

      <div data-field="links" data-pattern="people">
        <SouvenirLinkedCard
          owner="achievement"
          links={links}
          resolved={resolved}
          edit={(change) => achievementEdit(id, (current) => ({ links: change(current.links) }))}
        />
      </div>

      <RemoveButton onRemoved={onRemoved} />

      <DateSheet
        open={dating}
        onClose={() => setDating(false)}
        title={t("edit.label.date")}
        value={earnedOn}
        today={today}
        chips={["today", "yesterday"]}
        onPick={(day) =>
          void save(
            achievementEdit(id, () => ({ earnedOn: day })),
            t("edit.saved.date"),
          )
        }
      />
    </main>
  );
}

function RemoveButton({ onRemoved }: Pick<PageProps, "onRemoved">) {
  const { owner, show } = useDirectEdit();
  const [failed, setFailed] = useState(false);

  const remove = async () => {
    onRemoved(true);
    setFailed(false);
    try {
      show(await (await getDirectEdits()).remove(owner), t("progression.achievement.deleted"));
    } catch (error) {
      onRemoved(false);
      setFailed(!(error instanceof EditTargetGoneError));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <button
        type="button"
        onClick={() => void remove()}
        className="-ml-3 min-h-11 rounded-control px-3 font-semibold text-sourdine hover:bg-brume hover:text-encre"
        data-testid="achievement-delete"
      >
        {t("action.delete")}
      </button>
      {failed ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}
    </div>
  );
}

/** Deleted, or never there: as a souvenir's (`souvenir-detail.tsx`). */
function GoneAchievement({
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
  const wordsLeft = useWordsLeft({ kind: "achievement", id });
  const restorable = exists && (removedElsewhere || wordsLeft === true);

  return (
    <main className={MAIN}>
      <Back />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="achievement-gone">
          {removedHere && toastVisible
            ? t("progression.achievement.detail.deleted")
            : t(restorable ? "edit.gone" : "progression.achievement.detail.notFound")}
        </p>
        {restorable ? <GoneRestore owner={{ kind: "achievement", id }} /> : null}
        <Link href={ACHIEVEMENTS_HREF} className={buttonClasses({ variant: "secondary" })}>
          {t("progression.achievement.detail.backToList")}
        </Link>
      </div>
    </main>
  );
}
