"use client";

import { ChevronDown, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import type { ProjectSummary } from "@/application/code-projects/derived";
import { partitionProjects } from "@/application/code-projects/list-partition";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Toast } from "@/components/ui/Toast";
import type { CodeProject } from "@/domain/code-project";
import { projectIdeaGlances } from "@/domain/ideas/project-ideas";
import { t, tPlural } from "@/i18n";
import { projectHref, shiftDay } from "./code-projects-format";
import { ProjectActionsSheet, type ProjectAction } from "./project-actions-sheet";
import { ProjectRow } from "./project-row";
import { ProjectSheet } from "./project-sheet";
import { useCodeProjects, useProjectTidy, useRecordProgress } from "./use-code-projects";
import { markCodeProjectsRendered } from "./code-projects-marks";

const NOTICE_MS = 3_000;

/**
 * « Projets » (020 US1, US3, ui-routes § Projets list): the live projects, most recently advanced
 * first; a swipe right says « Avancé aujourd'hui », a swipe left deletes (with undo), and the
 * row's actions offer the same without a gesture. Archived projects wait under « Archivés ».
 */
export function ProjectList() {
  const router = useRouter();
  const { ready, today, summaries, progress, ideas } = useCodeProjects();
  // 024 FR-018: « 4 idées · Prochaine : … » under each live project.
  const glances = useMemo(() => projectIdeaGlances(ideas), [ideas]);
  const record = useRecordProgress();
  const tidy = useProjectTidy();
  const { toastVisible } = useUndoDelete();
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [actionsFor, setActionsFor] = useState<ProjectSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  // SC-006: the list is on screen with its data (once per visit).
  const marked = useRef(false);
  useEffect(() => {
    if (!ready || marked.current) return;
    marked.current = true;
    markCodeProjectsRendered("projects");
  }, [ready]);

  const { live, archived } = partitionProjects(summaries);
  const yesterday = today === "" ? "" : shiftDay(today, -1);
  const recordedYesterday = useMemo(
    () =>
      new Set(progress.filter((row) => row.progressOn === yesterday).map((row) => row.projectId)),
    [progress, yesterday],
  );

  function say(message: string) {
    setNotice(message);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS);
  }

  async function recordToday(project: CodeProject) {
    const result = await record(project);
    if (result.kind === "already_recorded") say(t("codeProjects.toast.alreadyToday"));
  }

  function act(project: CodeProject, action: ProjectAction) {
    switch (action) {
      case "today":
        return void recordToday(project);
      case "yesterday":
        return void record(project, yesterday);
      case "archive":
        return void tidy.archive(project);
      case "unarchive":
        return void tidy.unarchive(project);
      case "delete":
        return void tidy.remove(project);
      case "edit":
        return;
    }
  }

  const row = (summary: ProjectSummary) => (
    <ProjectRow
      key={summary.project.id}
      summary={summary}
      today={today}
      onRecordToday={() => recordToday(summary.project)}
      onDelete={() => tidy.remove(summary.project)}
      onActions={() => setActionsFor(summary)}
      // An archived project's ideas show only on its page and in search (024 US4-5).
      glance={summary.project.archivedAt === null ? glances.get(summary.project.id) : null}
    />
  );

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:pt-8">
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate">{t("codeProjects.list.title")}</h1>
          <p
            className="min-h-5 text-[0.8125rem] leading-snug font-medium text-sourdine"
            data-testid="projects-count"
          >
            {ready ? tPlural("codeProjects.list.count", live.length) : ""}
          </p>
        </div>
        <IconButton
          label={t("codeProjects.list.add")}
          icon={<Plus className="size-5" strokeWidth={2} />}
          onClick={() => setCreating(true)}
          data-testid="projects-add"
        />
      </header>

      {!ready ? (
        <div aria-busy="true" className="min-h-40" />
      ) : live.length === 0 ? (
        <div className="flex flex-col items-start gap-4 py-6" data-testid="projects-empty">
          <p className="max-w-prose text-encre">{t("codeProjects.list.empty")}</p>
          <Button variant="secondary" onClick={() => setCreating(true)}>
            {t("codeProjects.list.emptyAction")}
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col" data-testid="projects-list">
          {live.map(row)}
        </ul>
      )}

      {ready && archived.length > 0 ? (
        <section className="flex flex-col gap-1">
          <button
            type="button"
            aria-expanded={showArchived}
            aria-controls="projects-archived"
            onClick={() => setShowArchived((open) => !open)}
            className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 font-semibold text-sourdine transition-colors duration-150 hover:bg-brume hover:text-encre"
            data-testid="projects-archived-toggle"
          >
            {t("codeProjects.list.archived", { count: archived.length })}
            <ChevronDown
              className={`size-4 transition-transform duration-150 ${showArchived ? "rotate-180" : ""}`}
              strokeWidth={2}
              aria-hidden
            />
          </button>
          {showArchived ? (
            <ul className="flex flex-col" id="projects-archived" data-testid="projects-archived">
              {archived.map(row)}
            </ul>
          ) : null}
        </section>
      ) : null}

      <ProjectSheet
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(project) => {
          // A page never opened is not in the service worker's cache: offline, the new project
          // shows at the top of the list instead of an unreachable page.
          if (navigator.onLine) router.push(projectHref(project.id));
        }}
      />
      <ProjectActionsSheet
        project={actionsFor?.project ?? null}
        actions={[
          "today",
          "yesterday",
          actionsFor?.project.archivedAt ? "unarchive" : "archive",
          "delete",
        ]}
        done={{
          today: actionsFor?.recordedToday ?? false,
          yesterday: actionsFor ? recordedYesterday.has(actionsFor.project.id) : false,
        }}
        onAction={act}
        onClose={() => setActionsFor(null)}
        testIdPrefix="project-action"
        testId="project-actions-sheet"
      />
      {notice !== null && !toastVisible ? <Toast message={notice} /> : null}
    </main>
  );
}
