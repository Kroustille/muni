"use client";

import { Leaf, Sprout } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getCultureUseCases,
  getPlantUseCases,
  getRecordCareEventUseCases,
  subscribeSyncStatus,
} from "@/composition/client";
import { localCalendarDate } from "@/application/fitness/today";
import type { Plant } from "@/domain/plant";
import type { VegetableCulture } from "@/domain/vegetable-culture";
import { HubTabs } from "@/components/HubTabs";
import { HubLinkRow } from "@/components/hub/HubLinkRow";
import { PLANTS_TABS } from "@/components/hub-tabs-config";
import { t } from "@/i18n";
import { lastWateredLine } from "./plant-format";
import { PlantQuickAddForm } from "./plant-quick-add-form";
import {
  PlantListFilters,
  plantMatchesFilter,
  type PlantListFilterValue,
} from "./plant-list-filters";

export function PlantList() {
  const [plants, setPlants] = useState<Plant[]>([]);
  const [cultures, setCultures] = useState<VegetableCulture[]>([]);
  const [lastWateredByPlant, setLastWateredByPlant] = useState<Record<string, string | null>>({});
  const [filter, setFilter] = useState<PlantListFilterValue>("all");
  const refreshRef = useRef<(() => Promise<void>) | null>(null);

  const refresh = useCallback(async () => {
    const plantUc = await getPlantUseCases();
    const careUc = await getRecordCareEventUseCases();
    const cultureUc = await getCultureUseCases();
    const [allPlants, allCultures] = await Promise.all([
      plantUc.listPlants(),
      cultureUc.listCultures(),
    ]);
    setPlants(allPlants);
    setCultures(allCultures);
    const watered: Record<string, string | null> = {};
    await Promise.all(
      allPlants.map(async (plant) => {
        watered[plant.id] = await careUc.lastWateredForPlant(plant.id);
      }),
    );
    setLastWateredByPlant(watered);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unsubscribePlants: (() => void) | undefined;
    let unsubscribeSync: (() => void) | undefined;
    let previousSync: string | undefined;

    void getPlantUseCases().then(async (uc) => {
      refreshRef.current = refresh;
      await refresh();
      if (cancelled) return;
      unsubscribePlants = uc.subscribe(() => {
        void refresh();
      });
    });

    void subscribeSyncStatus((state) => {
      if (previousSync !== undefined && previousSync !== "idle" && state === "idle") {
        void refreshRef.current?.();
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
      refreshRef.current = null;
    };
  }, [refresh]);

  const filteredPlants = useMemo(
    () => plants.filter((p) => plantMatchesFilter(p.locationTag, filter)),
    [plants, filter],
  );

  const showCultures = filter === "potager";

  const onQuickAdd = async (title: string): Promise<void> => {
    const uc = await getPlantUseCases();
    await uc.createPlant({ title });
  };
  const today = localCalendarDate();

  const empty =
    filter === "potager"
      ? filteredPlants.length === 0 && cultures.length === 0
      : filteredPlants.length === 0;

  return (
    <div className="space-y-4" data-testid="plant-list">
      <h1>{t("plants.title")}</h1>
      <HubTabs tabs={PLANTS_TABS} labelKey="plants.nav" testId="plants-tabs" />

      <PlantListFilters value={filter} onChange={setFilter} />

      {empty ? (
        <p className="py-8 text-center text-sourdine" data-testid="plant-list-empty">
          {filter === "potager" ? t("plants.potager.empty") : t("plants.list.empty")}
        </p>
      ) : (
        <ul className="space-y-2">
          {filteredPlants.map((plant) => (
            <li key={plant.id}>
              <HubLinkRow
                href={`/plants/${plant.id}`}
                label={plant.title}
                hint={lastWateredLine(lastWateredByPlant[plant.id] ?? null, today)}
                icon={Leaf}
                domain="plants"
                testId={`plant-row-${plant.id}`}
              />
            </li>
          ))}
          {showCultures
            ? cultures.map((culture) => (
                <li key={culture.id}>
                  <HubLinkRow
                    href={`/plants/potager/${culture.id}`}
                    label={culture.title}
                    hint={culture.locationNote ?? ""}
                    icon={Sprout}
                    domain="plants"
                    testId={`culture-row-${culture.id}`}
                  />
                </li>
              ))
            : null}
        </ul>
      )}

      <PlantQuickAddForm
        testIdPrefix="plant"
        label={t("plants.quickAdd.label")}
        placeholder={t("plants.quickAdd.placeholder")}
        onAdd={onQuickAdd}
      />
    </div>
  );
}
