"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { proposeNameFromUrl } from "@/application/code-projects/derived";
import { getCodeProjectUseCases } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import {
  CodeProjectError,
  type CodeProject,
  type CodeProjectErrorCode,
} from "@/domain/code-project";
import { safeExternalUrl } from "@/domain/external-url";
import { t } from "@/i18n";
import { projectFieldError } from "./code-projects-format";

export type ProjectSheetProps = {
  open: boolean;
  onClose: () => void;
  /** Project to edit; omit to create one. */
  project?: CodeProject;
  /** Called with the saved project, right before the sheet closes. */
  onSaved?: (project: CodeProject) => void;
};

/**
 * « Nouveau projet » / « Modifier le projet » (020 FR-001–FR-003): a name, and an optional link
 * that proposes the name when it is still empty. Saves to IndexedDB, offline included.
 */
export function ProjectSheet(props: ProjectSheetProps) {
  if (!props.open) return null;
  return <ProjectSheetForm key={props.project?.id ?? "new"} {...props} />;
}

export const FIELD_LABEL = "text-[0.8125rem] font-semibold text-encre";
export const FIELD_INPUT =
  "min-h-11 rounded-control border bg-carte px-3 text-base text-encre placeholder:text-sourdine focus-visible:border-plume focus-visible:outline-2 focus-visible:outline-plume";

export function fieldBorder(invalid: boolean): string {
  return invalid ? "border-2 border-erreur" : "border-controle";
}

export function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-erreur">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type SheetError = CodeProjectErrorCode | "save_failed";

function ProjectSheetForm({ onClose, project, onSaved }: ProjectSheetProps) {
  const id = useId();
  const formId = `${id}-form`;
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(project?.name ?? "");
  const [url, setUrl] = useState(project?.url ?? "");
  /** The name the link proposed, replaced as long as the owner has not typed their own. */
  const [proposed, setProposed] = useState<string | null>(null);
  const [error, setError] = useState<SheetError | null>(null);
  const [saving, setSaving] = useState(false);

  const editing = project !== undefined;
  const nameError = error === "name_required" || error === "name_too_long";
  const urlError = error === "url_invalid" || error === "url_too_long";

  function changeUrl(value: string) {
    setUrl(value);
    if (urlError) setError(null);
    if (name.trim() !== "" && name !== proposed) return;
    const next = proposeNameFromUrl(value.trim());
    if (next !== null) {
      setName(next);
      setProposed(next);
    } else if (name === proposed) {
      setName("");
      setProposed(null);
    }
  }

  function checkUrl() {
    const value = url.trim();
    if (value !== "" && safeExternalUrl(value) === null) setError("url_invalid");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const useCases = await getCodeProjectUseCases();
      const fields = { name, url: url.trim() === "" ? null : url };
      const saved = editing
        ? await useCases.updateProject(project.id, fields)
        : await useCases.createProject(fields);
      onSaved?.(saved);
      onClose();
    } catch (caught) {
      setError(caught instanceof CodeProjectError ? caught.code : "save_failed");
      setSaving(false);
      if (caught instanceof CodeProjectError && caught.code.startsWith("name")) {
        nameRef.current?.focus();
      }
    }
  }

  const generalError = error !== null && !nameError && !urlError ? projectFieldError(error) : null;

  return (
    <Sheet
      open
      onClose={onClose}
      title={editing ? t("codeProjects.sheet.editTitle") : t("codeProjects.sheet.newTitle")}
      testId="project-sheet"
      initialFocusRef={nameRef}
      footer={
        <div className="flex flex-col gap-2">
          {generalError ? (
            <p role="alert" className="text-sm font-medium text-erreur">
              {generalError}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            <Button variant="quiet" onClick={onClose}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" form={formId} disabled={saving} data-testid="project-submit">
              {editing ? t("action.save") : t("codeProjects.sheet.create")}
            </Button>
          </div>
        </div>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 pt-1 pb-2">
        <Field
          id={`${id}-name`}
          label={t("codeProjects.field.name")}
          error={nameError && error ? projectFieldError(error) : undefined}
        >
          <input
            ref={nameRef}
            id={`${id}-name`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setProposed(null);
              if (nameError) setError(null);
            }}
            placeholder={t("codeProjects.field.namePlaceholder")}
            maxLength={100}
            required
            autoComplete="off"
            enterKeyHint="next"
            aria-invalid={nameError || undefined}
            aria-describedby={nameError ? `${id}-name-error` : undefined}
            className={`${FIELD_INPUT} ${fieldBorder(nameError)} w-full`}
            data-testid="project-name"
          />
        </Field>

        <Field
          id={`${id}-url`}
          label={t("codeProjects.field.url")}
          error={urlError && error ? projectFieldError(error) : undefined}
        >
          <input
            id={`${id}-url`}
            type="url"
            inputMode="url"
            value={url}
            onChange={(event) => changeUrl(event.target.value)}
            onBlur={checkUrl}
            placeholder={t("codeProjects.field.urlPlaceholder")}
            maxLength={2048}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            aria-invalid={urlError || undefined}
            aria-describedby={urlError ? `${id}-url-error` : undefined}
            className={`${FIELD_INPUT} ${fieldBorder(urlError)} w-full`}
            data-testid="project-url"
          />
        </Field>
      </form>
    </Sheet>
  );
}
