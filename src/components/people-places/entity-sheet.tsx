"use client";

import { useId, useRef, useState, type FormEvent } from "react";

import { getPeoplePlacesUseCases } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import {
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
  onSaved?: (entity: NamedEntity) => void;
};

/** « Nouvelle personne », « Nouveau lieu » (017 FR-001, FR-002): a name. */
export function EntitySheet(props: EntitySheetProps) {
  return props.open ? <EntitySheetForm {...props} /> : null;
}

function EntitySheetForm({ config, onClose, onSaved }: EntitySheetProps) {
  const id = useId();
  const formId = `${id}-form`;
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<PeoplePlacesErrorCode | "save_failed" | null>(null);
  const [saving, setSaving] = useState(false);
  const nameError = error === "name_required" || error === "name_too_long";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await config.useCases(await getPeoplePlacesUseCases()).create({ name });
      onSaved?.(saved);
      onClose();
    } catch (caught) {
      setError(caught instanceof PeoplePlacesError ? caught.code : "save_failed");
      setSaving(false);
      nameRef.current?.focus();
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(config.addTitleKey)}
      testId={`${config.testId}-sheet`}
      initialFocusRef={nameRef}
      footer={
        <div className="flex flex-col gap-2">
          {error !== null && !nameError ? (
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
              {t("people.add.submit")}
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
            enterKeyHint="done"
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
      </form>
    </Sheet>
  );
}
