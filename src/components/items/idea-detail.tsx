"use client";

import { Archive, CheckCircle2, Circle, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { DirectEditScope } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { statusLabelKey } from "@/components/lists/list-config";
import { IdeaProjectLine, showsRealizedDay } from "@/components/ideas/idea-project-line";
import { useIdeaProject } from "@/components/ideas/use-idea-project";
import { useProjectIdeaActions } from "@/components/ideas/use-project-idea-actions";
import { localTodayKey } from "@/components/rows/row-parts";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { getIdeaUseCases } from "@/composition/client";
import { ideaDisplayTitle, ideaFullText } from "@/domain/ideas/idea-text";
import type { IdeaStatus, Item } from "@/domain/item";
import { t } from "@/i18n";

import type { DirectPageProps } from "./direct-page";
import { ideaActions, ideaPageDates, ideaState } from "./idea-detail-model";

const STATE_ICON: Record<IdeaStatus, LucideIcon> = {
  open: Circle,
  realized: CheckCircle2,
  archived: Archive,
};

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris";
  } catch {
    return "Europe/Paris";
  }
}

/**
 * An idea's page (021 ui-routes « Idea page »), edited where it is read (028 stage 3): its state,
 * its text, when it was noted and closed, its project, two actions for the state, then a quiet
 * « Supprimer ». No « Liés », no stars, no cover.
 */
export function IdeaPage(props: DirectPageProps) {
  const { item, onReload } = props;
  return (
    <DirectEditScope key={item.id} owner={{ kind: "idea", id: item.id }} onSaved={onReload}>
      <LiveIdea {...props} />
    </DirectEditScope>
  );
}

function LiveIdea({ item, headingLevel, onDelete }: DirectPageProps) {
  const ideaProject = useIdeaProject(item.projectId ?? null);
  const { showUndo } = useUndoDelete();
  const projectIdea = useProjectIdeaActions();
  const [busy, setBusy] = useState(false);
  const [timeZone] = useState(deviceTimeZone);
  const state = ideaState(item);
  const StateIcon = STATE_ICON[state];
  const title = ideaDisplayTitle(item);
  const Heading = headingLevel === 1 ? "h1" : "h2";

  const changeState = async (to: IdeaStatus) => {
    if (busy || to === state) return;
    setBusy(true);
    try {
      if ((item.projectId ?? null) !== null) {
        // 024: a project idea's day and rank are written, and « Annuler » puts back its exact
        // status, day and place (FR-017).
        if (to === "realized") await projectIdea.realize(item);
        else if (to === "archived") await projectIdea.archive(item);
        else await projectIdea.reopen(item);
        return;
      }
      const ideas = await getIdeaUseCases();
      await ideas.setIdeaStatus(item.id, to);
      showUndo({
        message: t("list.statusChanged", { title, status: t(statusLabelKey(to)) }),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await ideas.setIdeaStatus(item.id, state);
        },
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="flex flex-col gap-5" aria-labelledby={`idea-title-${item.id}`}>
      <Heading id={`idea-title-${item.id}`} className="sr-only">
        {title}
      </Heading>
      <p
        data-testid="idea-state"
        data-state={state}
        className="inline-flex items-center gap-1.5 self-start rounded-full bg-plume-pale px-3 py-1 text-[0.8125rem] font-semibold text-plume"
      >
        <StateIcon aria-hidden className="size-4" strokeWidth={2} />
        {t(statusLabelKey(state))}
      </p>
      <EditHint />
      <IdeaText item={item} />
      <UnfinishedOffer field="text" />
      <p data-testid="idea-dates" className="text-[0.8125rem] text-sourdine">
        {ideaPageDates(item, timeZone, localTodayKey())
          // 024: a project idea's « Réalisée le … » reads under its project.
          .slice(0, showsRealizedDay(item) ? 1 : undefined)
          .join(" · ")}
      </p>
      <IdeaProjectLine item={item} ideaProject={ideaProject} />
      <div
        className="flex flex-wrap items-center gap-2"
        data-field="status"
        data-pattern="choice"
      >
        {ideaActions(item.status).map((action) => (
          <Button
            key={action.testId}
            variant={action.variant}
            disabled={busy}
            data-testid={action.testId}
            onClick={() => void changeState(action.to)}
          >
            {action.label}
          </Button>
        ))}
      </div>
      <div>
        <button
          type="button"
          onClick={onDelete}
          data-testid="detail-delete"
          className="-ml-3 inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre"
        >
          {t("action.delete")}
        </button>
      </div>
    </article>
  );
}

/** The idea itself: one long text, whose first line gives the title (021 FR-013, FR-014). */
function IdeaText({ item }: { item: Item }) {
  return (
    <DirectText
      field="text"
      name={t("ideas.edit.name")}
      value={ideaFullText(item)}
      rules={TEXT_RULES.idea.text!}
      className="font-voice text-[1.1875rem] leading-[1.5] text-encre"
      edit={(value) => ({
        owner: { kind: "idea", id: item.id },
        change: () => ({ text: value ?? "" }),
      })}
      messages={{
        changed: t("ideas.edit.saved"),
        blank: t("ideas.edit.blank"),
        tooLong: t("ideas.text.tooLong"),
      }}
      frame={(text) => (
        <div data-testid="idea-text" className="border-l-3 border-plume pl-3">
          {text}
        </div>
      )}
    />
  );
}
