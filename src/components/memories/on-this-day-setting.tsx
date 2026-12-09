"use client";

import { useEffect, useId, useState } from "react";

import { getOnThisDayUseCases } from "@/composition/client";
import { t } from "@/i18n";

/** Réglages › Souvenirs: « Afficher Ce jour-là » (015 FR-012, device preference R8). */
export function OnThisDaySetting() {
  const [enabled, setEnabled] = useState<boolean | undefined>(undefined);
  const labelId = useId();
  const hintId = useId();

  useEffect(() => {
    let cancelled = false;
    void getOnThisDayUseCases()
      .then((useCases) => useCases.getPrefs())
      .then((prefs) => {
        if (!cancelled) setEnabled(prefs.onThisDayEnabled);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle() {
    if (enabled === undefined) return;
    const next = !enabled;
    setEnabled(next);
    const useCases = await getOnThisDayUseCases();
    setEnabled((await useCases.setOnThisDayEnabled(next)).onThisDayEnabled);
  }

  const on = enabled === true;
  return (
    <section aria-labelledby="settings-memories-heading">
      <h2 id="settings-memories-heading" className="surtitre mb-2">
        {t("settings.memories")}
      </h2>
      <div className="flex items-center justify-between gap-4 rounded-card border border-trait bg-carte p-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span id={labelId} className="font-semibold">
            {t("settings.onThisDay.label")}
          </span>
          <span id={hintId} className="text-[0.8125rem] text-sourdine">
            {t("settings.onThisDay.hint")}
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={labelId}
          aria-describedby={hintId}
          disabled={enabled === undefined}
          onClick={() => void toggle()}
          className="relative inline-flex h-11 w-[3.25rem] shrink-0 items-center justify-center rounded-full"
          data-testid="settings-on-this-day"
        >
          <span
            aria-hidden
            className={`relative h-7 w-12 rounded-full border transition-colors duration-150 ${
              on ? "border-plume bg-plume" : "border-[var(--controle)] bg-brume"
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 size-[1.375rem] rounded-full shadow-sm transition-transform duration-150 motion-reduce:transition-none ${
                on ? "translate-x-5 bg-carte" : "translate-x-0 bg-[var(--controle)]"
              }`}
            />
          </span>
        </button>
      </div>
    </section>
  );
}
