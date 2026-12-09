"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";

import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import { HubEmptyState, HubPage } from "@/components/memories/hub-page";
import { useResolvedLinks } from "@/components/memories/use-souvenirs";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { t } from "@/i18n";
import { AchievementCard } from "./achievement-card";
import { groupAchievementsByYear } from "./achievement-format";
import { useLiveAchievements } from "./achievement-live";
import { AchievementSheet } from "./achievement-sheet";

/** « Ajouter »: quiet icon on phones (the + tile stays the primary), secondary button from md. */
function AddAchievementButton({ onClick }: { onClick: () => void }) {
  return (
    <>
      <span className="md:hidden">
        <IconButton
          label={t("progression.achievement.add")}
          icon={<Plus className="size-6" strokeWidth={1.75} />}
          onClick={onClick}
          data-testid="achievement-add"
        />
      </span>
      <span className="hidden md:block">
        <Button variant="secondary" onClick={onClick} data-testid="achievement-add">
          <Plus className="size-5" strokeWidth={1.75} aria-hidden />
          {t("action.add")}
        </Button>
      </span>
    </>
  );
}

/**
 * Réalisations tab (`/progression/realisations`, 015 T1563): what Muni noticed and what the user
 * added, newest first, by year. Calm empty state — no grid of locked badges (spec US5 AS5).
 */
export function AchievementList() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [today] = useState(() => souvenirCalendarDay());
  const achievements = useLiveAchievements((useCases) => useCases.listAchievements(), []);
  const allLinks = useMemo(
    () => (achievements ?? []).flatMap((achievement) => achievement.links),
    [achievements],
  );
  const resolvedLinks = useResolvedLinks(allLinks);
  const groups = useMemo(() => groupAchievementsByYear(achievements ?? []), [achievements]);
  const openSheet = () => setSheetOpen(true);

  return (
    <HubPage
      titleKey="progression.title"
      tabs={SOUVENIRS_TABS}
      action={<AddAchievementButton onClick={openSheet} />}
    >
      {achievements === undefined ? (
        <div aria-busy="true" className="min-h-40" />
      ) : achievements.length === 0 ? (
        <HubEmptyState
          messageKey="progression.achievements.empty"
          testId="progression-achievements-empty"
        >
          <Button variant="secondary" onClick={openSheet} data-testid="achievement-add-empty">
            {t("progression.achievement.add")}
          </Button>
        </HubEmptyState>
      ) : (
        groups.map((group) => (
          <section
            key={group.year}
            aria-labelledby={`achievements-${group.year}`}
            className="flex flex-col gap-3"
          >
            <h2 id={`achievements-${group.year}`} className="text-lg font-extrabold tabular-nums">
              {group.year}
            </h2>
            <ul className="flex flex-col gap-3" data-testid="achievement-list">
              {group.achievements.map((achievement) => (
                <li key={achievement.id}>
                  <AchievementCard
                    achievement={achievement}
                    today={today}
                    resolvedLinks={resolvedLinks}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <AchievementSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </HubPage>
  );
}
