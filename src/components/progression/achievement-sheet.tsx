"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";

import {
  AchievementError,
  type AchievementErrorCode,
} from "@/application/memories-growth/achievement-use-cases";
import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { getAchievementUseCases } from "@/composition/client";
import { LinkChip } from "@/components/memories/souvenir-chips";
import { linkKey } from "@/components/memories/souvenir-format";
import {
  SOUVENIR_LINK_PICKER,
  type SouvenirLinkPicker,
} from "@/components/memories/souvenir-link-picker-slot";
import { useResolvedLinks } from "@/components/memories/use-souvenirs";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import type { Achievement } from "@/domain/achievement";
import type { SouvenirLink } from "@/domain/souvenir";
import { t } from "@/i18n";
import { achievementErrorMessage } from "./achievement-format";

export type AchievementSheetProps = {
  open: boolean;
  onClose: () => void;
  /** Manual réalisation to edit; omit to add a new one. */
  achievement?: Achievement;
  /** Called with the saved réalisation, right before the sheet closes. */
  onSaved?: (achievement: Achievement) => void;
  /** « Relier à… » picker; defaults to the shared 016 picker used by souvenirs. */
  linkPicker?: SouvenirLinkPicker;
};

/**
 * Add / edit a manual réalisation (015 FR-022): title, date (today by default, never later),
 * the user's words and links. Saves to IndexedDB and closes after the local write, offline
 * included; sync follows in the background.
 */
export function AchievementSheet(props: AchievementSheetProps) {
  if (!props.open) return null;
  return <AchievementSheetForm key={props.achievement?.id ?? "new"} {...props} />;
}

const FIELD_LABEL = "text-[13px] font-semibold text-encre";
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

function AchievementSheetForm({
  onClose,
  achievement,
  onSaved,
  linkPicker = SOUVENIR_LINK_PICKER,
}: AchievementSheetProps) {
  const id = useId();
  const formId = `${id}-form`;
  const [today] = useState(() => souvenirCalendarDay());
  const [title, setTitle] = useState(achievement?.title ?? "");
  const [earnedOn, setEarnedOn] = useState(achievement?.earnedOn ?? today);
  const [body, setBody] = useState(achievement?.body ?? "");
  const [links, setLinks] = useState<SouvenirLink[]>(achievement?.links ?? []);
  const [error, setError] = useState<AchievementErrorCode | "save_failed" | null>(null);
  const [saving, setSaving] = useState(false);
  const resolved = useResolvedLinks(links);

  const editing = achievement !== undefined;
  const titleError = error === "title_required" || error === "title_too_long";
  const dateError = error === "future_date" || error === "invalid_date";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const fields = { title, earnedOn, body, links };
    try {
      const useCases = await getAchievementUseCases();
      const saved = editing
        ? await useCases.updateManualAchievement(achievement.id, fields)
        : await useCases.createManualAchievement(fields);
      onSaved?.(saved);
      onClose();
    } catch (caught) {
      setError(caught instanceof AchievementError ? caught.code : "save_failed");
      setSaving(false);
    }
  }

  const generalError =
    error === null || titleError || dateError
      ? null
      : error === "save_failed"
        ? t("memories.error.saveFailed")
        : achievementErrorMessage(error);

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        editing ? t("progression.achievement.sheet.edit") : t("progression.achievement.sheet.new")
      }
      testId="achievement-sheet"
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
            data-testid="achievement-submit"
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
          error={titleError ? achievementErrorMessage(error) : undefined}
        >
          <input
            id={`${id}-title`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("progression.achievement.field.titlePlaceholder")}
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
          label={t("progression.achievement.field.date")}
          error={dateError ? achievementErrorMessage(error) : undefined}
        >
          <input
            id={`${id}-date`}
            type="date"
            value={earnedOn}
            max={today}
            required
            onChange={(event) => setEarnedOn(event.target.value)}
            aria-invalid={dateError || undefined}
            aria-describedby={dateError ? `${id}-date-error` : undefined}
            className={`${FIELD_INPUT} ${fieldBorder(dateError)} min-w-44 self-start`}
          />
        </Field>

        <Field id={`${id}-body`} label={t("progression.achievement.field.body")}>
          <textarea
            id={`${id}-body`}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={t("progression.achievement.field.bodyPlaceholder")}
            rows={4}
            maxLength={5_000}
            className={`${FIELD_INPUT} ${fieldBorder(error === "body_too_long")} w-full py-2 font-voice text-[17px] leading-[1.45]`}
          />
        </Field>

        {links.length > 0 || linkPicker ? (
          <div className="flex flex-col gap-1.5">
            <span className={FIELD_LABEL}>{t("memories.field.links")}</span>
            <div className="flex flex-wrap items-center gap-2">
              {links.map((link) => {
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
