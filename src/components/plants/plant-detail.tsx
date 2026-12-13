"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  getPlantUseCases,
  getRecordCareEventUseCases,
  subscribeSyncStatus,
} from "@/composition/client";
import { localCalendarDate } from "@/application/fitness/today";
import type { Plant, PlantLocationTag } from "@/domain/plant";
import { DetailBackLink } from "@/components/DetailBackLink";
import { LinkedSection } from "@/components/links/linked-section";
import { QUIET_DELETE_CLASSES } from "@/components/ui/button-styles";
import { ChoiceChip } from "@/components/ui/Chip";
import { fieldClasses, fieldLabelClasses } from "@/components/ui/field-styles";
import { t, type MessageKey } from "@/i18n";
import { lastWateredLine } from "./plant-format";
import { PlantCareActions } from "./plant-care-actions";
import { PlantSeasonalHints } from "./plant-seasonal-hints";

const LOCATION_OPTIONS: { value: PlantLocationTag; labelKey: MessageKey }[] = [
  { value: "indoor", labelKey: "plants.location.indoor" },
  { value: "outdoor", labelKey: "plants.location.outdoor" },
  { value: "both", labelKey: "plants.location.both" },
];

export type PlantDetailProps = {
  plantId: string;
};

export function PlantDetail({ plantId }: PlantDetailProps) {
  const router = useRouter();
  const [plant, setPlant] = useState<Plant | undefined>();
  const [loaded, setLoaded] = useState(false);
  const [lastWatered, setLastWatered] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [notesDraft, setNotesDraft] = useState("");

  const refresh = useCallback(async () => {
    const plantUc = await getPlantUseCases();
    const careUc = await getRecordCareEventUseCases();
    const loadedPlant = await plantUc.getPlant(plantId);
    setLoaded(true);
    setPlant(loadedPlant);
    if (loadedPlant !== undefined) {
      setTitleDraft(loadedPlant.title);
      setNotesDraft(loadedPlant.notes ?? "");
      const last = await careUc.lastWateredForPlant(plantId);
      setLastWatered(last);
    }
  }, [plantId]);

  useEffect(() => {
    let cancelled = false;
    let unsubscribePlants: (() => void) | undefined;
    let unsubscribeSync: (() => void) | undefined;
    let previousSync: string | undefined;

    void getPlantUseCases().then(async (uc) => {
      if (cancelled) return;
      await refresh();
      unsubscribePlants = uc.subscribe(() => {
        void refresh();
      });
    });

    void subscribeSyncStatus((state) => {
      if (previousSync !== undefined && previousSync !== "idle" && state === "idle") {
        void refresh();
      }
      previousSync = state;
    }).then((unsub) => {
      if (cancelled) {
        unsub();
        return;
      }
      unsubscribeSync = unsub;
    });

    return () => {
      cancelled = true;
      unsubscribePlants?.();
      unsubscribeSync?.();
    };
  }, [refresh]);

  const saveTitle = async (): Promise<void> => {
    if (plant === undefined) return;
    const uc = await getPlantUseCases();
    const updated = await uc.updatePlant(plant.id, { title: titleDraft });
    setPlant(updated);
  };

  const saveNotes = async (): Promise<void> => {
    if (plant === undefined) return;
    const uc = await getPlantUseCases();
    const updated = await uc.updatePlant(plant.id, {
      notes: notesDraft.trim() === "" ? null : notesDraft.trim(),
    });
    setPlant(updated);
  };

  const setLocation = async (locationTag: PlantLocationTag): Promise<void> => {
    if (plant === undefined) return;
    const uc = await getPlantUseCases();
    const updated = await uc.updatePlant(plant.id, { locationTag });
    setPlant(updated);
  };

  const softDelete = async (): Promise<void> => {
    if (plant === undefined) return;
    const uc = await getPlantUseCases();
    await uc.softDeletePlant(plant.id);
    router.push("/plants");
  };

  if (!loaded) {
    return (
      <p className="text-sourdine" data-testid="plant-detail-loading">
        …
      </p>
    );
  }

  if (plant === undefined) {
    return (
      <p className="text-sourdine" data-testid="plant-not-found">
        {t("plants.notFound")}
      </p>
    );
  }

  if (plant.deletedAt !== null) {
    return (
      <p className="text-sourdine" data-testid="plant-not-found">
        {t("plants.notFound")}
      </p>
    );
  }

  return (
    <div className="space-y-4" data-testid="plant-detail">
      <DetailBackLink href="/plants" label={t("plants.title")} />

      <label className="flex flex-col gap-1">
        <span className={fieldLabelClasses()}>{t("plants.field.title")}</span>
        <input
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={() => void saveTitle()}
          className={fieldClasses({ className: "font-display text-xl font-bold" })}
          data-testid="plant-title"
        />
      </label>

      <div className="space-y-2">
        <p id="plant-location-label" className={fieldLabelClasses()}>
          {t("plants.field.location")}
        </p>
        <div
          role="group"
          aria-labelledby="plant-location-label"
          className="flex flex-wrap gap-2"
          data-testid="plant-location"
        >
          {LOCATION_OPTIONS.map((opt) => (
            <ChoiceChip
              key={opt.value}
              selected={plant.locationTag === opt.value}
              data-testid={`plant-location-${opt.value}`}
              onClick={() => void setLocation(opt.value)}
            >
              {t(opt.labelKey)}
            </ChoiceChip>
          ))}
        </div>
      </div>

      {/* The user's own words: Newsreader italic (FR-004). */}
      <label className="flex flex-col gap-1">
        <span className={fieldLabelClasses()}>{t("plants.field.notes")}</span>
        <textarea
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          onBlur={() => void saveNotes()}
          className={fieldClasses({ className: "min-h-24 py-2 font-voice text-[1.0625rem]" })}
          data-testid="plant-notes"
        />
      </label>

      <p className="text-sm text-sourdine" data-testid="plant-last-watered">
        {lastWateredLine(lastWatered, localCalendarDate())}
      </p>

      <PlantCareActions plantId={plant.id} onRecorded={() => void refresh()} />
      <PlantSeasonalHints plant={plant} onUpdated={setPlant} />

      {/* 015 T1526: souvenirs linked to this plant, « Relier à… » and « Créer un souvenir ». */}
      <LinkedSection target={{ kind: "plant", id: plant.id }} />

      {/* FR-003 / FR-036: delete is quiet text, never red. */}
      <button
        type="button"
        data-testid="plant-delete"
        onClick={() => void softDelete()}
        className={`-ml-3 ${QUIET_DELETE_CLASSES}`}
      >
        {t("plants.action.delete")}
      </button>
    </div>
  );
}
