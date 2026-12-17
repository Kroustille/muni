"use client";

import { Archive, CheckCircle2, Circle, type LucideIcon } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { statusLabelKey } from "@/components/lists/list-config";
import { IdeaProjectLine, showsRealizedDay } from "@/components/ideas/idea-project-line";
import type { IdeaProjectState } from "@/components/ideas/use-idea-project";
import { useProjectIdeaActions } from "@/components/ideas/use-project-idea-actions";
import { useHideBottomNav } from "@/components/nav-visibility";
import { localTodayKey } from "@/components/rows/row-parts";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { getIdeaUseCases } from "@/composition/client";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { IdeaStatus, Item } from "@/domain/item";
import { t } from "@/i18n";

import { DiscardSheet } from "./discard-sheet";
import { ideaActions, ideaEditCheck, ideaPageDates, ideaState } from "./idea-detail-model";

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
 * The idea page, read mode (021 FR-016, FR-017, ui-routes « Idea page »): its state, the text in
 * Newsreader with its line breaks, when it was noted and closed, two actions for the state, then
 * a quiet « Supprimer ». No « Liés », no stars, no cover.
 */
export function IdeaReadView({
  item,
  ideaProject,
  headingLevel = 1,
  onDelete,
}: {
  item: Item;
  /** The idea's project, read by the screen (`useIdeaProject`). */
  ideaProject: IdeaProjectState;
  headingLevel?: 1 | 2;
  onDelete: () => void;
}) {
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
      <p
        data-testid="idea-text"
        className="border-l-3 border-plume py-0.5 pl-3 font-voice text-[1.1875rem] leading-[1.5] whitespace-pre-wrap text-encre [overflow-wrap:anywhere]"
      >
        {item.notes ?? item.title}
      </p>
      <p data-testid="idea-dates" className="text-[0.8125rem] text-sourdine">
        {ideaPageDates(item, timeZone, localTodayKey())
          // 024: a project idea's « Réalisée le … » reads under its project.
          .slice(0, showsRealizedDay(item) ? 1 : undefined)
          .join(" · ")}
      </p>
      <IdeaProjectLine item={item} ideaProject={ideaProject} />
      <div className="flex flex-wrap items-center gap-2">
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

/**
 * The idea page, edit mode (`?edit=1`, 021 FR-027): one auto-growing text area, « Enregistrer »
 * writes the text and its title together (`updateIdeaText`). The screen's dirty guard and
 * « Modifications enregistrées » apply as for every item.
 */
export function IdeaEditMode({
  item,
  onDirtyChange,
  onSaved,
  onCancel,
  guardOpen,
  onKeepEditing,
  onDiscard,
}: {
  item: Item;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: () => void;
  onCancel: () => void;
  guardOpen: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
}) {
  useHideBottomNav(true);
  const fieldId = useId();
  const messageId = useId();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const initial = item.notes ?? item.title;
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const check = ideaEditCheck(value);

  useEffect(() => {
    onDirtyChange(value !== initial);
  }, [initial, onDirtyChange, value]);

  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (field === null) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [value]);

  const save = async () => {
    if (!check.canSave || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await (await getIdeaUseCases()).updateIdeaText(item.id, value);
      onSaved();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    // A short text keeps « Enregistrer » at the bottom of the screen, not under the field.
    <div className="flex min-h-safe-dvh flex-col">
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-4 pb-6">
        <h1 className="mb-4 text-xl break-words">
          {t("detail.editTitle", { title: ideaDisplayTitle(item) })}
        </h1>
        <form
          id={`${fieldId}-form`}
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label htmlFor={fieldId} className="text-sm font-semibold text-encre">
            {t("ideas.edit.label")}
          </label>
          <textarea
            id={fieldId}
            ref={fieldRef}
            data-testid="idea-edit-text"
            rows={3}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-describedby={check.message !== null ? messageId : undefined}
            autoCorrect="on"
            autoCapitalize="sentences"
            spellCheck
            className="min-h-24 w-full resize-none overflow-hidden rounded-control border border-controle bg-carte px-3.5 py-3 text-base leading-6 text-encre focus-visible:border-plume"
          />
          {check.message !== null ? (
            <p id={messageId} data-testid="idea-edit-hint" className="text-sm text-sourdine">
              {check.message}
            </p>
          ) : null}
          {failed ? (
            <p role="alert" className="text-sm text-erreur">
              {t("ideas.edit.error")}
            </p>
          ) : null}
        </form>
      </main>
      <div
        className="sticky bottom-0 z-20 border-t border-trait bg-carte px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        data-testid="detail-edit-bar"
        data-action-bar=""
      >
        <div className="mx-auto flex w-full max-w-2xl gap-3">
          <Button variant="secondary" className="flex-1" onClick={onCancel}>
            {t("action.cancel")}
          </Button>
          <Button
            type="submit"
            form={`${fieldId}-form`}
            className="flex-1"
            disabled={!check.canSave || saving}
            data-testid="idea-edit-save"
          >
            {t("action.save")}
          </Button>
        </div>
      </div>
      <DiscardSheet open={guardOpen} onKeepEditing={onKeepEditing} onDiscard={onDiscard} />
    </div>
  );
}
