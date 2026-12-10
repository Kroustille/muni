"use client";

import { useEffect, useState } from "react";
import { getFitnessUserSettings, updateFitnessUserSettings } from "@/composition/client";
import type { FitnessSettingsPatch } from "@/application/fitness/settings";
import { defaultFitnessUserSettings, type FitnessUserSettings } from "@/domain/fitness/workout-log";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

export default function FitnessSettingsPage() {
  const [settings, setSettings] = useState<FitnessUserSettings>(defaultFitnessUserSettings());
  // Only the settings changed here are saved: each one syncs on its own, so an untouched one
  // never overwrites what another device chose.
  const [changed, setChanged] = useState<FitnessSettingsPatch>({});

  useEffect(() => {
    void getFitnessUserSettings().then((row) => {
      if (row) setSettings(row);
    });
  }, []);

  const change = (patch: FitnessSettingsPatch) => {
    setSettings((current) => ({ ...current, ...patch }));
    setChanged((current) => ({ ...current, ...patch }));
  };

  const save = async () => {
    const saved = await updateFitnessUserSettings(changed);
    setSettings(saved);
    setChanged({});
  };

  return (
    <div className="mx-auto max-w-lg space-y-4 p-4" data-testid="fitness-settings">
      <h1>{t("fitness.settings.title")}</h1>
      <label className="block text-sm">
        {t("fitness.settings.chargeUnit")}
        <select
          className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
          value={settings.chargeUnit}
          onChange={(e) =>
            change({ chargeUnit: e.target.value as FitnessUserSettings["chargeUnit"] })
          }
        >
          <option value="kg">kg</option>
          <option value="lb">lb</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={settings.adherenceTrackingEnabled}
          onChange={(e) => change({ adherenceTrackingEnabled: e.target.checked })}
          data-testid="fitness-adherence-toggle"
        />
        {t("fitness.settings.adherence")}
      </label>
      <button
        type="button"
        className={buttonClasses()}
        onClick={() => void save()}
        data-testid="fitness-settings-save"
      >
        {t("fitness.action.save")}
      </button>
    </div>
  );
}
