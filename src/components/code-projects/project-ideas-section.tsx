"use client";

import { ChevronDown, Circle, CircleCheck, Ellipsis, GripVertical, Plus } from "lucide-react";
import Link from "next/link";
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { getProjectIdeaUseCases } from "@/composition/client";
import { ProjectPickerSheet } from "@/components/ideas/project-picker-sheet";
import { useProjectIdeaActions } from "@/components/ideas/use-project-idea-actions";
import { fieldClasses } from "@/components/ui/field-styles";
import { IconButton } from "@/components/ui/IconButton";
import { SortableList } from "@/components/ui/SortableList";
import { moveNeighbours } from "@/components/ui/sortable-list-logic";
import { partitionProjectIdeas } from "@/domain/ideas/project-ideas";
import { ideaDisplayTitle, ideaTextIssue } from "@/domain/ideas/idea-text";
import { effectiveRealizedOn, type Item } from "@/domain/item";
import { t, tPlural } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import { DayPickerSheet } from "./day-picker-sheet";
import {
  ARCHIVED_IDEA_ACTIONS,
  ProjectIdeaMenuSheet,
  REALIZED_IDEA_ACTIONS,
  openIdeaActions,
  type ProjectIdeaAction,
} from "./project-idea-menu-sheet";

const ROW = "flex min-h-14 items-center gap-1 py-1";
/** The title column: as tall as its row, so the title link stretched over it is a 44 px target. */
const TITLE_COLUMN = "relative flex min-w-0 flex-1 flex-col justify-center self-stretch";
const TITLE_LINK =
  "line-clamp-2 rounded-control font-semibold break-words text-encre [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline";

function ideaHref(idea: { id: string }): string {
  return `/items/${idea.id}`;
}

/** Which sheet the section has open, for which idea. */
type OpenSheet =
  | { kind: "menu"; idea: Item; actions: readonly ProjectIdeaAction[] }
  | { kind: "picker"; idea: Item }
  | { kind: "day"; idea: Item; mode: "realize" | "change" }
  | null;

/**
 * « Idées » on a project page (024 US1, US2, FR-002, FR-005 to FR-009): « Ajouter une idée », the
 * open ideas in their shared order (the first is « Prochaine »; drag, or the row's menu), then
 * the collapsed « Réalisées · {n} » and « Archivées · {n} ». Every write is local first.
 */
export function ProjectIdeasSection({
  projectId,
  ideas,
  today,
}: {
  projectId: string;
  /** Live ideas with a project (any project): `useCodeProjects().ideas`. */
  ideas: readonly Item[];
  today: string;
}) {
  const headingId = useId();
  const lists = useMemo(() => partitionProjectIdeas(ideas, projectId), [ideas, projectId]);
  const { open, realized, archived } = lists;
  const actions = useProjectIdeaActions();
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [showRealized, setShowRealized] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const openMenu = (idea: Item, menu: readonly ProjectIdeaAction[]) =>
    setSheet({ kind: "menu", idea, actions: menu });

  async function onAction(idea: Item, action: ProjectIdeaAction) {
    const useCases = await getProjectIdeaUseCases();
    switch (action) {
      case "realizedOtherDay":
        setSheet({ kind: "day", idea, mode: "realize" });
        return;
      case "changeDay":
        setSheet({ kind: "day", idea, mode: "change" });
        return;
      case "moveToTop":
        await useCases.moveToTop(idea.id);
        return;
      case "moveUp":
        await useCases.moveUp(idea.id);
        return;
      case "moveDown":
        await useCases.moveDown(idea.id);
        return;
      case "reopen":
        await actions.reopen(idea);
        return;
      case "changeProject":
        setSheet({ kind: "picker", idea });
        return;
      case "detach":
        await actions.detach(idea);
        return;
      case "archive":
        await actions.archive(idea);
        return;
      case "delete":
        await actions.remove(idea);
        return;
    }
  }

  async function onMove(id: string, toIndex: number) {
    const { previousId, nextId } = moveNeighbours(
      open.map((idea) => idea.id),
      id,
      toIndex,
    );
    await (await getProjectIdeaUseCases()).reorderIdea(id, { before: previousId, after: nextId });
  }

  const dayIdea = sheet?.kind === "day" ? sheet.idea : null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-2"
      data-testid="project-ideas"
    >
      <h2 id={headingId} className="text-base">
        {t("projectIdeas.section.title")}
      </h2>
      <AddIdeaField projectId={projectId} />
      {open.length === 0 ? (
        <p className="text-sm text-sourdine" data-testid="project-ideas-empty">
          {t("projectIdeas.empty")}
        </p>
      ) : (
        <SortableList
          items={open}
          getId={(idea) => idea.id}
          getLabel={ideaDisplayTitle}
          onMove={(id, toIndex) => void onMove(id, toIndex)}
          announcements={{
            start: (title, position, total) =>
              t("projectIdeas.drag.picked", { title, position, total }),
            move: (_title, position, total) => t("projectIdeas.drag.moved", { position, total }),
            drop: (title, position, total) =>
              t("projectIdeas.drag.dropped", { title, position, total }),
            cancel: (title, position) => t("projectIdeas.drag.cancelled", { title, position }),
          }}
          handleLabel={(title) => t("projectIdeas.drag.handle", { title })}
          instructions={t("projectIdeas.drag.instructions")}
          className="flex flex-col"
          itemClassName="border-b border-trait last:border-b-0"
          testId="project-ideas-open"
          renderItem={(idea, { handleProps }) => (
            <OpenIdeaRow
              idea={idea}
              next={idea.id === open[0]?.id}
              handleProps={handleProps}
              onRealize={() => void actions.realize(idea)}
              onMenu={() =>
                openMenu(
                  idea,
                  openIdeaActions(
                    open.findIndex((row) => row.id === idea.id),
                    open.length,
                  ),
                )
              }
            />
          )}
        />
      )}

      {realized.length > 0 ? (
        <Collapsible
          label={tPlural("projectIdeas.realized", realized.length)}
          expanded={showRealized}
          onToggle={() => setShowRealized((shown) => !shown)}
          testId="project-ideas-realized"
        >
          {realized.map((idea) => {
            const day = effectiveRealizedOn(idea);
            return (
              <li key={idea.id} className="border-b border-trait last:border-b-0">
                <div className={ROW} data-testid="project-idea-realized-row" data-day={day ?? ""}>
                  <span
                    aria-hidden
                    className="flex size-11 shrink-0 items-center justify-center text-plume"
                  >
                    <CircleCheck className="size-5" strokeWidth={2} />
                  </span>
                  <div className={TITLE_COLUMN}>
                    <Link
                      href={ideaHref(idea)}
                      className={TITLE_LINK}
                      data-testid="project-idea-realized-title"
                    >
                      {ideaDisplayTitle(idea)}
                    </Link>
                    {day !== null ? (
                      <span
                        className="text-[0.8125rem] text-sourdine"
                        data-testid="project-idea-realized-day"
                      >
                        {t("projectIdeas.realizedOn", { date: formatCalendarDateFr(day, today) })}
                      </span>
                    ) : null}
                  </div>
                  <IdeaMenuButton
                    idea={idea}
                    onClick={() => openMenu(idea, REALIZED_IDEA_ACTIONS)}
                  />
                </div>
              </li>
            );
          })}
        </Collapsible>
      ) : null}

      {archived.length > 0 ? (
        <Collapsible
          label={tPlural("projectIdeas.archived", archived.length)}
          expanded={showArchived}
          onToggle={() => setShowArchived((shown) => !shown)}
          testId="project-ideas-archived"
        >
          {archived.map((idea) => (
            <li key={idea.id} className="border-b border-trait last:border-b-0">
              <div className={ROW} data-testid="project-idea-archived-row">
                <div className={`${TITLE_COLUMN} pl-12`}>
                  <Link href={ideaHref(idea)} className={`${TITLE_LINK} text-sourdine`}>
                    {ideaDisplayTitle(idea)}
                  </Link>
                </div>
                <IdeaMenuButton idea={idea} onClick={() => openMenu(idea, ARCHIVED_IDEA_ACTIONS)} />
              </div>
            </li>
          ))}
        </Collapsible>
      ) : null}

      <ProjectIdeaMenuSheet
        idea={sheet?.kind === "menu" ? sheet.idea : null}
        actions={sheet?.kind === "menu" ? sheet.actions : []}
        onAction={(idea, action) => void onAction(idea, action)}
        onClose={() => setSheet((current) => (current?.kind === "menu" ? null : current))}
      />
      <ProjectPickerSheet
        open={sheet?.kind === "picker"}
        excludeId={projectId}
        onPick={(project) => {
          if (sheet?.kind === "picker") void actions.assign(sheet.idea, project);
        }}
        onClose={() => setSheet((current) => (current?.kind === "picker" ? null : current))}
      />
      <DayPickerSheet
        open={dayIdea !== null}
        today={today}
        initialDay={
          sheet?.kind === "day" && sheet.mode === "change"
            ? (effectiveRealizedOn(sheet.idea) ?? undefined)
            : undefined
        }
        title={
          sheet?.kind === "day" && sheet.mode === "change"
            ? t("projectIdeas.detail.changeDay")
            : t("projectIdeas.dayPicker.title")
        }
        confirmLabel={t("projectIdeas.dayPicker.confirm")}
        testId="project-idea-day-picker"
        onClose={() => setSheet((current) => (current?.kind === "day" ? null : current))}
        onRecord={async (day) => {
          if (sheet?.kind !== "day") return;
          if (sheet.mode === "change") await actions.changeDay(sheet.idea, day);
          else await actions.realize(sheet.idea, day);
        }}
      />
    </section>
  );
}

function OpenIdeaRow({
  idea,
  next,
  handleProps,
  onRealize,
  onMenu,
}: {
  idea: Item;
  next: boolean;
  handleProps: HTMLAttributes<HTMLElement>;
  onRealize: () => void;
  onMenu: () => void;
}) {
  const title = ideaDisplayTitle(idea);
  return (
    <div className={ROW} data-testid="project-idea-row" data-idea-id={idea.id}>
      <button
        type="button"
        aria-label={t("projectIdeas.realizeA11y", { title })}
        title={t("projectIdeas.realizeA11y", { title })}
        className="group flex size-11 shrink-0 items-center justify-center rounded-control text-sourdine transition-colors duration-150 hover:bg-plume-pale hover:text-plume"
        onClick={onRealize}
        data-testid="project-idea-realize"
      >
        <Circle aria-hidden className="size-5 group-hover:hidden" strokeWidth={1.75} />
        <CircleCheck aria-hidden className="hidden size-5 group-hover:block" strokeWidth={2} />
      </button>
      <div className={TITLE_COLUMN}>
        {next ? (
          <span className="surtitre text-plume" data-testid="project-idea-next">
            {t("projectIdeas.next")}
          </span>
        ) : null}
        <Link href={ideaHref(idea)} className={TITLE_LINK} data-testid="project-idea-title">
          {title}
        </Link>
      </div>
      <span
        {...handleProps}
        className="flex size-11 shrink-0 cursor-grab items-center justify-center rounded-control text-sourdine hover:bg-brume hover:text-encre active:cursor-grabbing"
        data-testid="project-idea-handle"
      >
        <GripVertical aria-hidden className="size-5" strokeWidth={1.75} />
      </span>
      <IdeaMenuButton idea={idea} onClick={onMenu} />
    </div>
  );
}

function IdeaMenuButton({ idea, onClick }: { idea: Item; onClick: () => void }) {
  return (
    <IconButton
      label={t("projectIdeas.menu.label", { title: ideaDisplayTitle(idea) })}
      icon={<Ellipsis className="size-5" strokeWidth={1.75} />}
      onClick={onClick}
      className="shrink-0"
      data-testid="project-idea-menu"
    />
  );
}

function Collapsible({
  label,
  expanded,
  onToggle,
  testId,
  children,
}: {
  label: string;
  expanded: boolean;
  onToggle: () => void;
  testId: string;
  children: ReactNode;
}) {
  const listId = useId();
  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={onToggle}
        className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre"
        data-testid={`${testId}-toggle`}
      >
        {label}
        <ChevronDown
          aria-hidden
          className={`size-4 transition-transform duration-150 ${expanded ? "rotate-180" : ""}`}
          strokeWidth={2}
        />
      </button>
      {expanded ? (
        <ul id={listId} className="flex flex-col" data-testid={testId}>
          {children}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * « Ajouter une idée » (FR-002, SC-001): one line that grows; Return saves, Shift + Return adds a
 * line. The field clears and keeps focus, so the next idea is typed without a tap.
 */
function AddIdeaField({ projectId }: { projectId: string }) {
  const fieldId = useId();
  const messageId = useId();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const pending = useRef(false);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);
  const issue = ideaTextIssue(text);

  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (field === null) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [text]);

  async function save() {
    if (pending.current || issue !== null) return;
    pending.current = true;
    setFailed(false);
    const value = text;
    try {
      await (await getProjectIdeaUseCases()).addProjectIdea(projectId, value);
      setText((current) => (current === value ? "" : current));
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      fieldRef.current?.focus();
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void save();
  }

  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void save();
      }}
    >
      <label htmlFor={fieldId} className="sr-only">
        {t("projectIdeas.add.label")}
      </label>
      <div className="flex items-start gap-2">
        <textarea
          id={fieldId}
          ref={fieldRef}
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("projectIdeas.add.placeholder")}
          enterKeyHint="done"
          autoCapitalize="sentences"
          autoCorrect="on"
          spellCheck
          aria-describedby={issue === "too_long" || failed ? messageId : undefined}
          className={fieldClasses({
            className: "min-w-0 flex-1 resize-none overflow-hidden py-2.5 leading-6",
          })}
          data-testid="project-idea-input"
        />
        {issue === null ? (
          <IconButton
            type="submit"
            variant="secondary"
            label={t("projectIdeas.add.label")}
            icon={<Plus className="size-5" strokeWidth={2.25} />}
            // The field keeps the focus (and the phone keyboard) for the next idea.
            onMouseDown={(event) => event.preventDefault()}
            className="shrink-0"
            data-testid="project-idea-add"
          />
        ) : null}
      </div>
      {issue === "too_long" ? (
        <p id={messageId} className="text-sm text-sourdine">
          {t("ideas.text.tooLong")}
        </p>
      ) : failed ? (
        <p id={messageId} role="alert" className="text-sm text-erreur">
          {t("codeProjects.error.saveFailed")}
        </p>
      ) : null}
    </form>
  );
}
