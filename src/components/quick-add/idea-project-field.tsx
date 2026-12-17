"use client";

import { FolderCode, X } from "lucide-react";
import { useState } from "react";

import type { PickedProject } from "@/components/ideas/project-picker-sheet";
import { ChoiceChip } from "@/components/ui/Chip";
import { t } from "@/i18n";

/** Keeps the field focused (and the phone keyboard up) while choosing. */
const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();

/**
 * « Projet » on the « Idée » chip (024 FR-003, styled as 017's « Avec qui ? »): optional, so
 * saving with the text alone stays one gesture. A chosen project stays for the next ideas of the
 * session; on a project page it starts preset, and « Retirer le projet » clears it.
 */
export function IdeaProjectField({
  projects,
  value,
  onChange,
}: {
  /** Live, non-archived projects. */
  projects: readonly PickedProject[];
  value: PickedProject | null;
  onChange: (project: PickedProject | null) => void;
}) {
  const [open, setOpen] = useState(false);

  if (value !== null) {
    return (
      <div className="flex items-center gap-1 px-2">
        <div
          role="group"
          aria-label={t("quickAdd.idea.projectA11y", { name: value.name })}
          className="inline-flex min-h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full py-1 pr-1 pl-3 text-sm font-semibold text-encre"
          style={{ backgroundColor: "color-mix(in srgb, var(--plume) 14%, transparent)" }}
          data-testid="quick-add-idea-project"
        >
          <FolderCode className="size-3.5 shrink-0 text-plume" strokeWidth={2} aria-hidden />
          <span className="truncate">{value.name}</span>
          <button
            type="button"
            aria-label={t("quickAdd.idea.projectClear")}
            title={t("quickAdd.idea.projectClear")}
            onMouseDown={keepFocus}
            onClick={() => {
              setOpen(false);
              onChange(null);
            }}
            className="-my-1.5 flex size-11 shrink-0 items-center justify-center rounded-full text-sourdine hover:text-encre"
            data-testid="quick-add-idea-project-clear"
          >
            <X className="size-4" strokeWidth={2.25} aria-hidden />
          </button>
        </div>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="px-2">
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => setOpen(true)}
          className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-plume hover:bg-plume-pale"
          data-testid="quick-add-idea-project-open"
        >
          <FolderCode className="size-4" strokeWidth={2} aria-hidden />
          {t("quickAdd.idea.project")}
        </button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t("quickAdd.idea.project")}
      className="flex flex-wrap gap-1.5 px-2 py-1"
    >
      {projects.map((project) => (
        <ChoiceChip
          key={project.id}
          selected={false}
          onMouseDown={keepFocus}
          onClick={() => onChange(project)}
          className="max-w-full"
          data-testid="quick-add-idea-project-option"
        >
          <span className="truncate">{project.name}</span>
        </ChoiceChip>
      ))}
    </div>
  );
}
