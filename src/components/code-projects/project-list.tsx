"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { ProjectSummary } from "@/application/code-projects/derived";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Toast } from "@/components/ui/Toast";
import { t, tPlural } from "@/i18n";
import { projectHref } from "./code-projects-format";
import { ProjectRow } from "./project-row";
import { ProjectSheet } from "./project-sheet";
import { useCodeProjects, useRecordProgress } from "./use-code-projects";

const NOTICE_MS = 3_000;

/**
 * « Projets » (020 US1, ui-routes § Projets list): the live projects, most recently advanced
 * first, a swipe right to say « Avancé aujourd'hui », and « Ajouter » for a new one.
 */
export function ProjectList() {
  const router = useRouter();
  const { ready, today, summaries } = useCodeProjects();
  const record = useRecordProgress();
  const { toastVisible } = useUndoDelete();
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  const live = summaries.filter((row) => row.project.archivedAt === null);

  async function recordToday(summary: ProjectSummary) {
    const result = await record(summary.project);
    if (result.kind === "already_recorded") {
      setNotice(t("codeProjects.toast.alreadyToday"));
      clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS);
    }
  }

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
      ) : summaries.length === 0 ? (
        <div className="flex flex-col items-start gap-4 py-6" data-testid="projects-empty">
          <p className="max-w-prose text-encre">{t("codeProjects.list.empty")}</p>
          <Button variant="secondary" onClick={() => setCreating(true)}>
            {t("codeProjects.list.emptyAction")}
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col" data-testid="projects-list">
          {live.map((summary) => (
            <ProjectRow
              key={summary.project.id}
              summary={summary}
              today={today}
              onRecordToday={() => recordToday(summary)}
            />
          ))}
        </ul>
      )}

      <ProjectSheet
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(project) => {
          // A page never opened is not in the service worker's cache: offline, the new project
          // shows at the top of the list instead of an unreachable page.
          if (navigator.onLine) router.push(projectHref(project.id));
        }}
      />
      {notice !== null && !toastVisible ? <Toast message={notice} /> : null}
    </main>
  );
}
