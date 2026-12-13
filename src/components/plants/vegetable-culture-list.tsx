"use client";

import { Sprout } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getCultureUseCases, subscribeSyncStatus } from "@/composition/client";
import type { VegetableCulture } from "@/domain/vegetable-culture";
import { HubTabs } from "@/components/HubTabs";
import { HubLinkRow } from "@/components/hub/HubLinkRow";
import { PLANTS_TABS } from "@/components/hub-tabs-config";
import { t } from "@/i18n";
import { PlantQuickAddForm } from "./plant-quick-add-form";

export function VegetableCultureList() {
  const [cultures, setCultures] = useState<VegetableCulture[]>([]);
  const refreshRef = useRef<(() => Promise<void>) | null>(null);

  const refresh = useCallback(async () => {
    const uc = await getCultureUseCases();
    setCultures(await uc.listCultures());
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unsubscribeSync: (() => void) | undefined;
    let previousSync: string | undefined;

    refreshRef.current = refresh;
    void refresh();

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
      unsubscribeSync?.();
      refreshRef.current = null;
    };
  }, [refresh]);

  const onQuickAdd = async (title: string): Promise<void> => {
    const uc = await getCultureUseCases();
    await uc.createCulture({ title });
    await refresh();
  };

  return (
    <div className="space-y-4" data-testid="vegetable-culture-list">
      <h1>{t("plants.potager.title")}</h1>
      <HubTabs tabs={PLANTS_TABS} labelKey="plants.nav" testId="plants-tabs" />

      {cultures.length === 0 ? (
        <p className="py-8 text-center text-sourdine" data-testid="potager-list-empty">
          {t("plants.potager.empty")}
        </p>
      ) : (
        <ul className="space-y-2">
          {cultures.map((culture) => (
            <li key={culture.id}>
              <HubLinkRow
                href={`/plants/potager/${culture.id}`}
                label={culture.title}
                hint={culture.locationNote ?? ""}
                icon={Sprout}
                domain="plants"
                testId={`potager-row-${culture.id}`}
              />
            </li>
          ))}
        </ul>
      )}

      <PlantQuickAddForm
        testIdPrefix="potager"
        label={t("plants.potager.quickAdd.label")}
        placeholder={t("plants.potager.quickAdd.placeholder")}
        onAdd={onQuickAdd}
      />
    </div>
  );
}
