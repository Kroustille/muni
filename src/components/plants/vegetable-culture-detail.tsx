"use client";

import { useCallback, useEffect, useState } from "react";
import { getCultureUseCases } from "@/composition/client";
import { localCalendarDate } from "@/application/fitness/today";
import type { VegetableCulture } from "@/domain/vegetable-culture";
import type { VegetableMilestoneType } from "@/domain/vegetable-milestone";
import { DetailBackLink } from "@/components/DetailBackLink";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { fieldClasses, fieldLabelClasses } from "@/components/ui/field-styles";
import { Toast } from "@/components/ui/Toast";
import { t, type MessageKey } from "@/i18n";

const MILESTONES: { type: VegetableMilestoneType; labelKey: MessageKey }[] = [
  { type: "sow", labelKey: "plants.milestone.sow" },
  { type: "transplant", labelKey: "plants.milestone.transplant" },
  { type: "thin", labelKey: "plants.milestone.thin" },
  { type: "harvest", labelKey: "plants.milestone.harvest" },
];

export type VegetableCultureDetailProps = {
  cultureId: string;
};

export function VegetableCultureDetail({ cultureId }: VegetableCultureDetailProps) {
  const today = localCalendarDate();
  const [culture, setCulture] = useState<VegetableCulture | undefined>();
  const [titleDraft, setTitleDraft] = useState("");
  const [locationNote, setLocationNote] = useState("");
  const [variety, setVariety] = useState("");
  const [notes, setNotes] = useState("");
  const [activeMilestone, setActiveMilestone] = useState<VegetableMilestoneType | null>(null);
  const [milestoneDate, setMilestoneDate] = useState(today);
  const [dedupeMessage, setDedupeMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const uc = await getCultureUseCases();
    const loaded = await uc.getCulture(cultureId);
    setCulture(loaded);
    if (loaded !== undefined) {
      setTitleDraft(loaded.title);
      setLocationNote(loaded.locationNote ?? "");
      setVariety(loaded.variety ?? "");
      setNotes(loaded.notes ?? "");
    }
  }, [cultureId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const persist = async (
    patch: Partial<Pick<VegetableCulture, "title" | "locationNote" | "variety" | "notes">>,
  ): Promise<void> => {
    if (culture === undefined) return;
    const uc = await getCultureUseCases();
    const next = {
      title: patch.title ?? culture.title,
      locationNote:
        patch.locationNote !== undefined
          ? patch.locationNote === null || patch.locationNote.trim() === ""
            ? null
            : patch.locationNote.trim()
          : culture.locationNote,
      variety:
        patch.variety !== undefined
          ? patch.variety === null || patch.variety.trim() === ""
            ? null
            : patch.variety.trim()
          : culture.variety,
      notes:
        patch.notes !== undefined
          ? patch.notes === null || patch.notes.trim() === ""
            ? null
            : patch.notes.trim()
          : culture.notes,
    };
    const updated = await uc.updateCulture(culture.id, next);
    setCulture(updated);
  };

  const recordMilestone = async (type: VegetableMilestoneType): Promise<void> => {
    if (culture === undefined) return;
    const uc = await getCultureUseCases();
    const result = await uc.recordMilestone({
      cultureId: culture.id,
      milestoneType: type,
      occurredAt: milestoneDate,
    });
    if (result.kind === "deduped") {
      setDedupeMessage(t("plants.dedupe.today"));
      window.setTimeout(() => setDedupeMessage(null), 4000);
    }
    setActiveMilestone(null);
  };

  if (culture === undefined) {
    return (
      <p className="text-sourdine" data-testid="culture-detail-loading">
        …
      </p>
    );
  }

  if (culture.deletedAt !== null) {
    return (
      <p className="text-sourdine" data-testid="culture-not-found">
        {t("plants.culture.notFound")}
      </p>
    );
  }

  return (
    <div className="space-y-4" data-testid="vegetable-culture-detail">
      <DetailBackLink href="/plants/potager" label={t("plants.potager.title")} />

      <label className="flex flex-col gap-1">
        <span className={fieldLabelClasses()}>{t("plants.field.title")}</span>
        <input
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={() => void persist({ title: titleDraft })}
          className={fieldClasses({ className: "font-display text-xl font-bold" })}
          data-testid="culture-title"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className={fieldLabelClasses()}>{t("plants.field.locationNote")}</span>
        <input
          value={locationNote}
          onChange={(e) => setLocationNote(e.target.value)}
          onBlur={() => void persist({ locationNote })}
          className={fieldClasses()}
          data-testid="culture-location-note"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className={fieldLabelClasses()}>{t("plants.field.variety")}</span>
        <input
          value={variety}
          onChange={(e) => setVariety(e.target.value)}
          onBlur={() => void persist({ variety })}
          className={fieldClasses()}
          data-testid="culture-variety"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className={fieldLabelClasses()}>{t("plants.field.notes")}</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => void persist({ notes })}
          className={fieldClasses({ className: "min-h-24 py-2 font-voice text-[1.0625rem]" })}
          data-testid="culture-notes"
        />
      </label>

      <div className="space-y-2" data-testid="culture-milestones">
        <h2 className="text-base">{t("plants.potager.nav")}</h2>
        <div className="flex flex-wrap gap-2">
          {MILESTONES.map((m) => (
            <Button
              key={m.type}
              type="button"
              variant="secondary"
              data-testid={`culture-milestone-${m.type}`}
              onClick={() => {
                setActiveMilestone(m.type);
                setMilestoneDate(today);
              }}
            >
              {t(m.labelKey)}
            </Button>
          ))}
        </div>
        {activeMilestone !== null ? (
          <div
            className={cardClasses({ padding: "sm", className: "flex flex-wrap items-end gap-2" })}
          >
            <input
              type="date"
              max={today}
              value={milestoneDate}
              onChange={(e) => setMilestoneDate(e.target.value)}
              className={fieldClasses()}
              aria-label={t("plants.care.date")}
              data-testid="culture-milestone-date"
            />
            <Button
              type="button"
              variant="secondary"
              data-testid="culture-milestone-save"
              onClick={() => void recordMilestone(activeMilestone)}
            >
              {t("plants.action.save")}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setActiveMilestone(null)}>
              {t("action.cancel")}
            </Button>
          </div>
        ) : null}
      </div>

      {dedupeMessage !== null ? <Toast message={dedupeMessage} /> : null}
    </div>
  );
}
