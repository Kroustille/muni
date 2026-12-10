"use client";

import { HubLinkRow } from "@/components/hub/HubLinkRow";
import { PRACTICE_ENTRIES } from "@/components/nav-config";
import { practiceRowView } from "@/components/practices/practice-row";
import { usePracticeActivities } from "@/components/practices/use-practice-activities";
import { t } from "@/i18n";

/**
 * Pratiques (016 ui-routes, amended 2026-12-10): Sport, Musique and Plantes one tap away, each
 * with what happened last, read from the device (« Dernière séance hier », « Séance en cours ·
 * Reprendre », « Pratiqué il y a 3 jours », « Dernier arrosage aujourd'hui »).
 */
export default function PracticesPage() {
  const { today, activities } = usePracticeActivities(PRACTICE_ENTRIES);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:pt-8">
      <h1>{t("practices.title")}</h1>
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {PRACTICE_ENTRIES.map((entry, index) => {
          const view = practiceRowView(entry, activities[index] ?? null, today);
          return (
            <li key={entry.key}>
              <HubLinkRow
                testId={`practice-entry-${entry.key}`}
                href={view.href}
                label={t(entry.labelKey)}
                hint={view.hint}
                icon={entry.icon}
                domain={entry.domain}
              />
            </li>
          );
        })}
      </ul>
    </main>
  );
}
