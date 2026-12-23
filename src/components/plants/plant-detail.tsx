"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { EditTargetGoneError } from "@/application/direct-edit/types";
import { localCalendarDate } from "@/application/fitness/today";
import { DetailBackLink } from "@/components/DetailBackLink";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { LinkedSection } from "@/components/links/linked-section";
import { QUIET_DELETE_CLASSES } from "@/components/ui/button-styles";
import { ChoiceChip } from "@/components/ui/Chip";
import { getDirectEdits, getPlantUseCases, getRecordCareEventUseCases } from "@/composition/client";
import type { Plant, PlantLocationTag } from "@/domain/plant";
import { t, type MessageKey } from "@/i18n";

import { GardenGone, GardenName, GardenNotes, plantEdit } from "./garden-fields";
import { PlantCareActions } from "./plant-care-actions";
import { lastWateredLine } from "./plant-format";
import { PlantSeasonalHints } from "./plant-seasonal-hints";
import { useGardenReading } from "./use-garden-reading";

const LOCATION_OPTIONS: { value: PlantLocationTag; labelKey: MessageKey }[] = [
  { value: "indoor", labelKey: "plants.location.indoor" },
  { value: "outdoor", labelKey: "plants.location.outdoor" },
  { value: "both", labelKey: "plants.location.both" },
];
const back = () => ({ href: "/plants", label: t("plants.title") });

/** `plant`: deleted ones included; null when there is none. */
type PlantReading = { plant: Plant | null; lastWatered: string | null };

const plantSource = async (id: string) => {
  const [plants, care] = await Promise.all([getPlantUseCases(), getRecordCareEventUseCases()]);
  return {
    async read(): Promise<PlantReading> {
      const [plant, lastWatered] = await Promise.all([
        plants.getPlant(id),
        care.lastWateredForPlant(id),
      ]);
      return { plant: plant ?? null, lastWatered };
    },
    follow: [plants.subscribe, care.subscribe],
  };
};

export type PlantDetailProps = {
  plantId: string;
};

/** A plant (`/plants/[id]`, 013): its name, its place and its notes are edited there (028). */
export function PlantDetail({ plantId }: PlantDetailProps) {
  const { reading, reload } = useGardenReading(plantSource, plantId);
  return (
    <DirectEditScope key={plantId} owner={{ kind: "plant", id: plantId }} onSaved={reload}>
      <PlantPage reading={reading} />
    </DirectEditScope>
  );
}

function PlantPage({ reading }: { reading: PlantReading | undefined }) {
  const { shown, removedHere, setRemovedHere } = useLastLive(reading?.plant);

  if (reading === undefined || (shown === null && removedHere))
    return <main className="min-h-24" aria-busy="true" data-testid="plant-detail-loading" />;
  if (shown === null)
    return (
      <GardenGone
        exists={reading.plant !== null}
        back={back()}
        message={t("plants.notFound")}
        testId="plant-not-found"
      />
    );
  return <LivePlant plant={shown} lastWatered={reading.lastWatered} onRemoved={setRemovedHere} />;
}

function LivePlant({
  plant,
  lastWatered,
  onRemoved,
}: {
  plant: Plant;
  lastWatered: string | null;
  onRemoved(removed: boolean): void;
}) {
  const router = useRouter();
  const { owner, open, save, show } = useDirectEdit();
  const [failed, setFailed] = useState(false);
  const { id, notes, locationTag } = plant;
  const of = { kind: "plant", id } as const;

  const remove = async () => {
    setFailed(false);
    onRemoved(true);
    try {
      show(await (await getDirectEdits()).remove(owner), t("plants.edit.deleted"));
      router.push(back().href);
    } catch (error) {
      onRemoved(false);
      setFailed(!(error instanceof EditTargetGoneError));
    }
  };

  return (
    <main className="flex flex-col gap-4" data-editing="direct" data-testid="plant-detail">
      <DetailBackLink {...back()} />
      <GardenName of={of} title={plant.title} />

      <EditHint />

      <div
        role="group"
        aria-label={t("plants.field.location")}
        className="flex flex-wrap gap-2"
        data-field="location"
        data-pattern="choice"
        data-testid="plant-location"
      >
        {LOCATION_OPTIONS.map(({ value, labelKey }) => (
          <ChoiceChip
            key={value}
            selected={locationTag === value}
            data-value={value}
            data-testid={`plant-location-${value}`}
            onClick={() =>
              void save(plantEdit(id, { locationTag: value }), t("plants.edit.saved.location"))
            }
          >
            {t(labelKey)}
          </ChoiceChip>
        ))}
      </div>

      <GardenNotes of={of} notes={notes} />

      <AddLine
        fields={
          notes === null
            ? [
                {
                  field: "notes",
                  label: t("plants.field.notes"),
                  name: t("plants.edit.addName.notes"),
                  onOpen: () => open("notes"),
                },
              ]
            : []
        }
      />

      <p className="text-sm text-sourdine" data-testid="plant-last-watered">
        {lastWateredLine(lastWatered, localCalendarDate())}
      </p>

      <PlantCareActions plantId={id} />
      <PlantSeasonalHints plant={plant} />

      {/* 015 T1526: souvenirs linked to this plant, « Relier à… » and « Créer un souvenir ». */}
      <LinkedSection target={of} direct />

      <div>
        {/* 016 FR-003 / FR-036: delete is quiet text, never red. */}
        <button
          type="button"
          data-testid="plant-delete"
          onClick={() => void remove()}
          className={`-ml-3 ${QUIET_DELETE_CLASSES}`}
        >
          {t("plants.action.delete")}
        </button>
        {failed ? (
          <p role="alert" className="text-sm font-medium text-erreur">
            {t("edit.failed")}
          </p>
        ) : null}
      </div>
    </main>
  );
}
