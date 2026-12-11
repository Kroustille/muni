"use client";

import { useEffect, useRef, useState } from "react";
import { getFitnessUserSettings, updateFitnessUserSettings } from "@/composition/client";
import type { FitnessSettingsPatch } from "@/application/fitness/settings";
import {
  defaultFitnessUserSettings,
  suggestionsEnabled,
  type FitnessUserSettings,
} from "@/domain/fitness/workout-log";
import { DetailBackLink } from "@/components/DetailBackLink";
import { SwitchRow } from "@/components/fitness/switch-row";
import { t } from "@/i18n";

const SAVED_FLASH_MS = 2000;

/**
 * Réglages du sport (019 ui-routes, FR-034, FR-070): each switch saves at once, alone and
 * stamped, so a setting left untouched never overwrites what another device chose.
 */
export default function FitnessSettingsPage() {
  const [settings, setSettings] = useState<FitnessUserSettings>(defaultFitnessUserSettings());
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    void getFitnessUserSettings().then((row) => {
      if (row) setSettings(row);
      setLoaded(true);
    });
    return () => clearTimeout(timer.current);
  }, []);

  const change = async (patch: FitnessSettingsPatch) => {
    setSettings((current) => ({ ...current, ...patch }));
    const stored = await updateFitnessUserSettings(patch);
    setSettings(stored);
    setSaved(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaved(false), SAVED_FLASH_MS);
  };

  return (
    <div className="mx-auto max-w-lg p-4" data-testid="fitness-settings">
      <DetailBackLink href="/fitness" label={t("fitness.workout.back")} />
      <h1 className="mt-1">{t("fitness.settings.title")}</h1>
      <div className="mt-4 flex flex-col gap-5 rounded-card bg-carte p-4 shadow-carte">
        <SwitchRow
          label={t("fitness.settings.suggestions")}
          hint={t("fitness.settings.suggestionsHint")}
          checked={suggestionsEnabled(settings)}
          disabled={!loaded}
          testId="fitness-suggestions-toggle"
          onChange={(on) => void change({ progressionSuggestionsEnabled: on })}
        />
        <SwitchRow
          label={t("fitness.settings.adherence")}
          checked={settings.adherenceTrackingEnabled}
          disabled={!loaded}
          testId="fitness-adherence-toggle"
          onChange={(on) => void change({ adherenceTrackingEnabled: on })}
        />
      </div>
      <p
        role="status"
        className={`mt-3 text-sm text-sourdine transition-opacity duration-150 ${saved ? "opacity-100" : "opacity-0"}`}
        data-testid="fitness-settings-saved"
      >
        {saved ? t("fitness.settings.saved") : ""}
      </p>
    </div>
  );
}
