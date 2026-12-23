"use client";

import { useId, useRef, useState, type FormEvent, type RefObject } from "react";

import { Button } from "@/components/ui/Button";
import { fieldClasses, fieldLabelClasses } from "@/components/ui/field-styles";
import { Sheet } from "@/components/ui/Sheet";
import { t } from "@/i18n";

type PageError = "invalid" | "tooHigh";

export type WhereAreYouSheetProps = {
  open: boolean;
  title: string;
  /** The day's page, else the book's. */
  page: number | null;
  pageCount: number | null;
  /** « Retirer ce jour »: a recorded day that is not the finish day. */
  canRemove: boolean;
  /** Null = saved: the sheet then closes itself. */
  onSave(text: string): Promise<PageError | null>;
  /** The sheet closes itself after calling it. */
  onRemove(): void;
  onClose(): void;
};

export function pageErrorText(error: PageError, pageCount: number | null): string {
  return error === "tooHigh" && pageCount !== null
    ? t("readingDays.sheet.tooHigh", { total: pageCount })
    : t("validation.pagesReadInvalid");
}

/**
 * « Où en es-tu ? » (026 FR-005): the optional page reached today, and « Retirer ce jour ». Opened
 * by a tap on « ✓ Lu aujourd'hui », never by itself.
 */
export function WhereAreYouSheet(props: WhereAreYouSheetProps) {
  if (!props.open) return null;
  return <WhereAreYouForm {...props} />;
}

function WhereAreYouForm({
  title,
  page,
  pageCount,
  canRemove,
  onSave,
  onRemove,
  onClose,
}: WhereAreYouSheetProps) {
  const id = useId();
  const formId = `${id}-form`;
  const fieldRef = useRef<HTMLInputElement>(null);
  // Until something is typed, it follows the page: one just typed in the fiche is still being saved.
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? (page === null ? "" : String(page));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    let failure: string | null;
    try {
      const refused = await onSave(text);
      failure = refused === null ? null : pageErrorText(refused, pageCount);
    } catch {
      failure = t("memories.error.saveFailed");
    }
    if (failure === null) {
      onClose();
      return;
    }
    setError(failure);
    setSaving(false);
    fieldRef.current?.focus();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("readingDays.sheet.title")}
      testId="where-are-you"
      initialFocusRef={fieldRef}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button type="submit" form={formId} disabled={saving} data-testid="where-are-you-save">
            {t("action.save")}
          </Button>
        </div>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 pt-1 pb-2">
        <p className="font-semibold break-words">{title}</p>
        <PageField
          id={`${id}-page`}
          value={text}
          onChange={(value) => {
            setTyped(value);
            setError(null);
          }}
          pageCount={pageCount}
          error={error}
          fieldRef={fieldRef}
        />
        {canRemove ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              onRemove();
              onClose();
            }}
            className="-ml-2 min-h-11 w-fit rounded-control px-2 font-semibold text-sourdine hover:bg-brume hover:text-encre"
            data-testid="where-are-you-remove"
          >
            {t("readingDays.remove")}
          </button>
        ) : null}
      </form>
    </Sheet>
  );
}

/** « Page [ 212 ] sur 640 », with the error under it. */
export function PageField({
  id,
  value,
  onChange,
  pageCount,
  error,
  fieldRef,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  pageCount: number | null;
  error: string | null;
  fieldRef?: RefObject<HTMLInputElement | null>;
}) {
  const totalId = `${id}-total`;
  const errorId = `${id}-error`;
  const describedBy = [pageCount === null ? null : totalId, error === null ? null : errorId]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={fieldLabelClasses()}>
        {t("readingDays.sheet.page")}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fieldRef}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error === null ? undefined : true}
          aria-describedby={describedBy || undefined}
          className={fieldClasses({ invalid: error !== null, className: "w-24 tabular-nums" })}
          data-testid="where-are-you-page"
        />
        {pageCount === null ? null : (
          <span id={totalId} className="text-sourdine tabular-nums">
            {t("readingDays.sheet.total", { total: pageCount })}
          </span>
        )}
      </div>
      {error === null ? null : (
        <p id={errorId} role="alert" className="text-sm text-erreur">
          {error}
        </p>
      )}
    </div>
  );
}
