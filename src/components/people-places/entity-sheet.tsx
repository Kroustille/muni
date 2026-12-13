"use client";

import { useId, useRef, useState, type FormEvent } from "react";

import { getPeoplePlacesUseCases } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import {
  NAMED_ENTITY_NOTE_MAX,
  PeoplePlacesError,
  type NamedEntity,
  type PeoplePlacesErrorCode,
} from "@/domain/named-entity";
import { t } from "@/i18n";
import { entityErrorKey, type EntityConfig } from "./entity-config";

const LABEL = "text-[13px] font-semibold text-encre";
const INPUT =
  "min-h-11 w-full rounded-control border bg-carte px-3 text-base text-encre placeholder:text-sourdine focus-visible:border-plume focus-visible:outline-2 focus-visible:outline-plume";
const border = (invalid: boolean) => (invalid ? "border-2 border-erreur" : "border-controle");

export type EntitySheetProps = {
  config: EntityConfig;
  open: boolean;
  onClose: () => void;
  /** The person or place to edit; omit to create one (a single « Nom » field). */
  entity?: NamedEntity;
  /** Focus the note first (« Ajouter un mot »). */
  focusNote?: boolean;
  onSaved?: (entity: NamedEntity) => void;
};

/** « Nouvelle personne » / « Modifier » (FR-001, FR-002): a name, and a note when editing. */
export function EntitySheet(props: EntitySheetProps) {
  if (!props.open) return null;
  return <EntitySheetForm key={props.entity?.id ?? "new"} {...props} />;
}

function EntitySheetForm({ config, onClose, entity, focusNote, onSaved }: EntitySheetProps) {
  const id = useId();
  const formId = `${id}-form`;
  const nameRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [name, setName] = useState(entity?.name ?? "");
  const [note, setNote] = useState(entity?.note ?? "");
  const [error, setError] = useState<PeoplePlacesErrorCode | "save_failed" | null>(null);
  const [saving, setSaving] = useState(false);
  const editing = entity !== undefined;
  const nameError = error === "name_required" || error === "name_too_long";
  const noteError = error === "note_too_long";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const useCases = config.useCases(await getPeoplePlacesUseCases());
      const cleanNote = note.trim() === "" ? null : note;
      let saved: NamedEntity;
      if (editing) {
        saved = entity;
        if (name !== entity.name) saved = await useCases.rename(entity.id, name);
        if (cleanNote !== entity.note) saved = await useCases.setNote(entity.id, cleanNote);
      } else {
        saved = await useCases.create({ name, note: cleanNote });
      }
      onSaved?.(saved);
      onClose();
    } catch (caught) {
      const code = caught instanceof PeoplePlacesError ? caught.code : "save_failed";
      setError(code);
      setSaving(false);
      if (code === "note_too_long") noteRef.current?.focus();
      else nameRef.current?.focus();
    }
  }

  const general = error !== null && !nameError && !noteError;

  return (
    <Sheet
      open
      onClose={onClose}
      title={editing ? t("people.edit.title") : t(config.addTitleKey)}
      testId={`${config.testId}-sheet`}
      initialFocusRef={focusNote ? noteRef : nameRef}
      footer={
        <div className="flex flex-col gap-2">
          {general ? (
            <p role="alert" className="text-sm font-medium text-erreur">
              {t(entityErrorKey(config, error))}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            <Button variant="quiet" onClick={onClose}>
              {t("action.cancel")}
            </Button>
            <Button
              type="submit"
              form={formId}
              disabled={saving}
              data-testid={`${config.testId}-submit`}
            >
              {editing ? t("people.edit.save") : t("people.add.submit")}
            </Button>
          </div>
        </div>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 pt-1 pb-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-name`} className={LABEL}>
            {t("people.field.name")}
          </label>
          <input
            ref={nameRef}
            id={`${id}-name`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (nameError) setError(null);
            }}
            maxLength={config.nameMax}
            required
            autoComplete="off"
            enterKeyHint={editing ? "next" : "done"}
            aria-invalid={nameError || undefined}
            aria-describedby={nameError ? `${id}-name-error` : undefined}
            className={`${INPUT} ${border(nameError)}`}
            data-testid={`${config.testId}-name`}
          />
          {nameError && error ? (
            <p id={`${id}-name-error`} role="alert" className="text-sm font-medium text-erreur">
              {t(entityErrorKey(config, error))}
            </p>
          ) : null}
        </div>
        {editing ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-note`} className={LABEL}>
              {t("people.field.note")}
            </label>
            <textarea
              ref={noteRef}
              id={`${id}-note`}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                if (noteError) setError(null);
              }}
              rows={3}
              maxLength={NAMED_ENTITY_NOTE_MAX}
              placeholder={t(config.notePlaceholderKey)}
              aria-invalid={noteError || undefined}
              className={`${INPUT} ${border(noteError)} py-2.5 font-voice text-[1.0625rem]`}
              data-testid={`${config.testId}-note`}
            />
            {noteError ? (
              <p role="alert" className="text-sm font-medium text-erreur">
                {t("people.error.note_too_long")}
              </p>
            ) : null}
          </div>
        ) : null}
      </form>
    </Sheet>
  );
}
