"use client";

import { Heart } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import {
  SouvenirError,
  souvenirCalendarDay,
  type SouvenirErrorCode,
} from "@/application/memories-growth/souvenir-use-cases";
import { getSouvenirUseCases } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { BOOK_MOODS, type BookMood } from "@/domain/item-book";
import type { Souvenir, SouvenirLink } from "@/domain/souvenir";
import { t } from "@/i18n";
import { SouvenirEntityField } from "@/components/people-places/souvenir-entity-field";
import { LinkChip } from "./souvenir-chips";
import { linkKey, moodLabel, souvenirErrorMessage } from "./souvenir-format";
import { SOUVENIR_LINK_PICKER, type SouvenirLinkPicker } from "./souvenir-link-picker-slot";
import { useResolvedLinks } from "./use-souvenirs";

export type SouvenirPrefill = {
  title?: string;
  occurredOn?: string;
  /** E.g. the item the user comes from (« Créer un souvenir » on a detail page). */
  links?: SouvenirLink[];
};

export type SouvenirSheetProps = {
  open: boolean;
  onClose: () => void;
  /** Souvenir to edit; omit to create a new one. */
  souvenir?: Souvenir;
  /** Initial values when creating. */
  prefill?: SouvenirPrefill;
  /** Called with the saved souvenir, right before the sheet closes. */
  onSaved?: (souvenir: Souvenir) => void;
  /** « Relier à… » picker; defaults to the shared slot (see souvenir-link-picker-slot.ts). */
  linkPicker?: SouvenirLinkPicker;
};

/**
 * Create / edit a souvenir (015 US1): title, date (today by default, never later), mood, place,
 * text in the user's own words, favourite and links. Saves to IndexedDB and closes after the
 * local write, offline included; sync follows in the background.
 */
export function SouvenirSheet(props: SouvenirSheetProps) {
  if (!props.open) return null;
  return <SouvenirSheetForm key={props.souvenir?.id ?? "new"} {...props} />;
}

const FIELD_LABEL = "text-[13px] font-semibold text-encre";
/**
 * People have their own row (« Avec », 017); Liés shows the rest. Places stay in Liés until the
 * « Où » row replaces the free-text place (017 US3, T1733).
 */
export const isPersonLink = (link: SouvenirLink): boolean => link.kind === "person";

const FIELD_INPUT =
  "min-h-11 rounded-control border bg-carte px-3 text-base text-encre placeholder:text-sourdine focus-visible:border-plume focus-visible:outline-2 focus-visible:outline-plume";

function fieldBorder(invalid: boolean): string {
  return invalid ? "border-2 border-erreur" : "border-controle";
}

function Field({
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

function SouvenirSheetForm({
  onClose,
  souvenir,
  prefill,
  onSaved,
  linkPicker = SOUVENIR_LINK_PICKER,
}: SouvenirSheetProps) {
  const id = useId();
  const formId = `${id}-form`;
  const [today] = useState(() => souvenirCalendarDay());
  const [title, setTitle] = useState(souvenir?.title ?? prefill?.title ?? "");
  const [occurredOn, setOccurredOn] = useState(
    souvenir?.occurredOn ?? prefill?.occurredOn ?? today,
  );
  const [mood, setMood] = useState<BookMood | null>(souvenir?.mood ?? null);
  const [place, setPlace] = useState(souvenir?.place ?? "");
  const [body, setBody] = useState(souvenir?.body ?? "");
  const [favourite, setFavourite] = useState(souvenir?.favourite ?? false);
  const [links, setLinks] = useState<SouvenirLink[]>(souvenir?.links ?? prefill?.links ?? []);
  const [error, setError] = useState<SouvenirErrorCode | "save_failed" | null>(null);
  const [saving, setSaving] = useState(false);
  const resolved = useResolvedLinks(links);

  const editing = souvenir !== undefined;
  const titleError = error === "title_required" || error === "title_too_long";
  const dateError = error === "future_date" || error === "invalid_date";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const fields = { title, occurredOn, mood, place, body, favourite, links };
    try {
      const useCases = await getSouvenirUseCases();
      const saved = editing
        ? await useCases.updateSouvenir(souvenir.id, fields)
        : await useCases.createSouvenir(fields);
      onSaved?.(saved);
      onClose();
    } catch (caught) {
      setError(caught instanceof SouvenirError ? caught.code : "save_failed");
      setSaving(false);
    }
  }

  const generalError =
    error === null || titleError || dateError
      ? null
      : error === "save_failed"
        ? t("memories.error.saveFailed")
        : souvenirErrorMessage(error);

  return (
    <Sheet
      open
      onClose={onClose}
      title={editing ? t("memories.sheet.edit") : t("memories.sheet.new")}
      testId="souvenir-sheet"
      footer={
        <div className="flex flex-col gap-2">
          {generalError ? (
            <p role="alert" className="text-sm font-medium text-erreur">
              {generalError}
            </p>
          ) : null}
          <Button
            type="submit"
            form={formId}
            fullWidth
            disabled={saving}
            data-testid="souvenir-submit"
          >
            {editing ? t("action.save") : t("action.add")}
          </Button>
        </div>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 pt-1 pb-2">
        <Field
          id={`${id}-title`}
          label={t("field.title")}
          error={titleError ? souvenirErrorMessage(error) : undefined}
        >
          <input
            id={`${id}-title`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("memories.field.titlePlaceholder")}
            maxLength={200}
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={titleError || undefined}
            aria-describedby={titleError ? `${id}-title-error` : undefined}
            className={`${FIELD_INPUT} ${fieldBorder(titleError)} w-full`}
          />
        </Field>

        <Field
          id={`${id}-date`}
          label={t("memories.field.date")}
          error={dateError ? souvenirErrorMessage(error) : undefined}
        >
          <input
            id={`${id}-date`}
            type="date"
            value={occurredOn}
            max={today}
            required
            onChange={(event) => setOccurredOn(event.target.value)}
            aria-invalid={dateError || undefined}
            aria-describedby={dateError ? `${id}-date-error` : undefined}
            className={`${FIELD_INPUT} ${fieldBorder(dateError)} min-w-44 self-start`}
          />
        </Field>

        <fieldset className="flex flex-col gap-1.5">
          <legend className={`${FIELD_LABEL} mb-1.5`}>{t("memories.field.mood")}</legend>
          <div className="flex flex-wrap gap-2" data-testid="souvenir-mood-choices">
            {BOOK_MOODS.map((value) => (
              <FilterChip
                key={value}
                selected={mood === value}
                onClick={() => setMood(mood === value ? null : value)}
              >
                {moodLabel(value)}
              </FilterChip>
            ))}
          </div>
        </fieldset>

        <Field id={`${id}-place`} label={t("memories.field.place")}>
          <input
            id={`${id}-place`}
            value={place}
            onChange={(event) => setPlace(event.target.value)}
            placeholder={t("memories.field.placePlaceholder")}
            maxLength={200}
            autoComplete="off"
            className={`${FIELD_INPUT} ${fieldBorder(error === "place_too_long")} w-full`}
          />
        </Field>

        <Field id={`${id}-body`} label={t("memories.field.body")}>
          <textarea
            id={`${id}-body`}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={t("memories.field.bodyPlaceholder")}
            rows={4}
            maxLength={10_000}
            className={`${FIELD_INPUT} ${fieldBorder(error === "body_too_long")} w-full py-2 font-voice text-[17px] leading-[1.45]`}
          />
        </Field>

        <div>
          <FilterChip
            selected={favourite}
            onClick={() => setFavourite(!favourite)}
            data-testid="souvenir-favourite-toggle"
          >
            <Heart
              className={`size-4 ${favourite ? "fill-current" : ""}`}
              strokeWidth={2}
              aria-hidden
            />
            {t("memories.field.favourite")}
          </FilterChip>
        </div>

        <SouvenirEntityField kind="person" links={links} onChange={setLinks} removable />

        {links.length > 0 || linkPicker ? (
          <div className="flex flex-col gap-1.5">
            <span className={FIELD_LABEL}>{t("memories.field.links")}</span>
            <div className="flex flex-wrap items-center gap-2">
              {links
                .filter((link) => !isPersonLink(link))
                .map((link) => {
                  const row = resolved.get(linkKey(link));
                  if (row === undefined) return null;
                  return (
                    <LinkChip
                      key={linkKey(link)}
                      resolved={row}
                      onRemove={() =>
                        setLinks(links.filter((other) => linkKey(other) !== linkKey(link)))
                      }
                    />
                  );
                })}
              {linkPicker?.({ links, onChange: setLinks })}
            </div>
          </div>
        ) : null}
      </form>
    </Sheet>
  );
}
