"use client";

import { useState } from "react";
import { getRecordCareEventUseCases } from "@/composition/client";
import { localCalendarDate } from "@/application/fitness/today";
import type { PlantCareEventType } from "@/domain/plant-care-event";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { ChoiceChip } from "@/components/ui/Chip";
import { fieldClasses, fieldLabelClasses } from "@/components/ui/field-styles";
import { Toast } from "@/components/ui/Toast";
import { t, type MessageKey } from "@/i18n";

const CARE_MENU_TYPES: PlantCareEventType[] = ["fertilize", "repot", "prune", "mist", "other"];

const CARE_LABEL_KEY: Record<PlantCareEventType, MessageKey> = {
  water: "plants.care.water",
  fertilize: "plants.care.fertilize",
  repot: "plants.care.repot",
  prune: "plants.care.prune",
  mist: "plants.care.mist",
  other: "plants.care.other",
};

export type PlantCareActionsProps = {
  plantId: string;
  onRecorded?: () => void;
};

export function PlantCareActions({ plantId, onRecorded }: PlantCareActionsProps) {
  const today = localCalendarDate();
  const [waterDate, setWaterDate] = useState(today);
  const [menuOpen, setMenuOpen] = useState(false);
  const [careType, setCareType] = useState<PlantCareEventType>("fertilize");
  const [careDate, setCareDate] = useState(today);
  const [careNotes, setCareNotes] = useState("");
  const [dedupeMessage, setDedupeMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const showDedupe = (): void => {
    setDedupeMessage(t("plants.dedupe.today"));
    window.setTimeout(() => setDedupeMessage(null), 4000);
  };

  const recordWater = async (): Promise<void> => {
    setBusy(true);
    try {
      const uc = await getRecordCareEventUseCases();
      const result = await uc.recordPlantWatered(plantId, waterDate);
      if (result.kind === "deduped") showDedupe();
      else onRecorded?.();
    } finally {
      setBusy(false);
    }
  };

  const recordOtherCare = async (): Promise<void> => {
    setBusy(true);
    try {
      const uc = await getRecordCareEventUseCases();
      await uc.recordCareEvent({
        plantId,
        eventType: careType,
        occurredAt: careDate,
        notes: careNotes.trim() === "" ? null : careNotes.trim(),
      });
      setMenuOpen(false);
      setCareNotes("");
      onRecorded?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="plant-care-actions">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className={fieldLabelClasses()}>{t("plants.care.date")}</span>
          <input
            type="date"
            max={today}
            value={waterDate}
            onChange={(e) => setWaterDate(e.target.value)}
            className={fieldClasses()}
            data-testid="plant-water-date"
          />
        </label>
        {/* On a phone the + tile is the screen's one primary (design spec § 3.4). */}
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          data-testid="plant-water-button"
          onClick={() => void recordWater()}
        >
          {t("plants.care.water")}
        </Button>
      </div>

      <div className="relative">
        <Button
          type="button"
          variant="secondary"
          data-testid="plant-care-menu-toggle"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {t("plants.care.menu")}
        </Button>
        {menuOpen ? (
          <div
            className={cardClasses({ padding: "sm", className: "mt-2 space-y-3" })}
            data-testid="plant-care-menu"
          >
            <div role="group" aria-label={t("plants.care.types")} className="flex flex-wrap gap-2">
              {CARE_MENU_TYPES.map((type) => (
                <ChoiceChip
                  key={type}
                  selected={careType === type}
                  data-testid={`plant-care-type-${type}`}
                  onClick={() => setCareType(type)}
                >
                  {t(CARE_LABEL_KEY[type])}
                </ChoiceChip>
              ))}
            </div>
            <label className="flex flex-col gap-1">
              <span className={fieldLabelClasses()}>{t("plants.care.date")}</span>
              <input
                type="date"
                max={today}
                value={careDate}
                onChange={(e) => setCareDate(e.target.value)}
                className={fieldClasses()}
                data-testid="plant-care-date"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={fieldLabelClasses()}>{t("plants.care.notes")}</span>
              <textarea
                value={careNotes}
                onChange={(e) => setCareNotes(e.target.value)}
                className={fieldClasses({ className: "min-h-20 py-2 font-voice text-[1.0625rem]" })}
                data-testid="plant-care-notes"
              />
            </label>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              data-testid="plant-care-save"
              onClick={() => void recordOtherCare()}
            >
              {t("plants.care.save")}
            </Button>
          </div>
        ) : null}
      </div>

      {dedupeMessage !== null ? <Toast message={dedupeMessage} /> : null}
    </div>
  );
}
