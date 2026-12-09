"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";

import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import type { Souvenir } from "@/domain/souvenir";
import { t, tPlural } from "@/i18n";
import { formatMonthYearFr } from "@/i18n/format";
import { HubEmptyState, HubPage } from "./hub-page";
import { SouvenirCard } from "./souvenir-card";
import { capitalize } from "./souvenir-format";
import { SouvenirSheet } from "./souvenir-sheet";
import { useLiveSouvenirs, useResolvedLinksOf } from "./use-souvenirs";

type MonthGroup = { month: string; souvenirs: Souvenir[] };

/** Souvenirs are already newest first; consecutive ones of the same month share a heading. */
function groupByMonth(souvenirs: readonly Souvenir[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const souvenir of souvenirs) {
    const month = souvenir.occurredOn.slice(0, 7);
    const last = groups.at(-1);
    if (last?.month === month) last.souvenirs.push(souvenir);
    else groups.push({ month, souvenirs: [souvenir] });
  }
  return groups;
}

/** « Ajouter »: quiet icon on phones (the + tile stays the primary), secondary button from md. */
function AddSouvenirButton({ onClick }: { onClick: () => void }) {
  return (
    <>
      <span className="md:hidden">
        <IconButton
          label={t("memories.add")}
          icon={<Plus className="size-6" strokeWidth={1.75} />}
          onClick={onClick}
          data-testid="souvenir-add"
        />
      </span>
      <span className="hidden md:block">
        <Button variant="secondary" onClick={onClick} data-testid="souvenir-add">
          <Plus className="size-5" strokeWidth={1.75} aria-hidden />
          {t("action.add")}
        </Button>
      </span>
    </>
  );
}

/** Souvenirs tab (`/souvenirs/liste`, 015 T1523): newest first, by month, favourites filter. */
export function SouvenirList() {
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [today] = useState(() => souvenirCalendarDay());
  const souvenirs = useLiveSouvenirs((useCases) => useCases.listSouvenirs(), []);
  const resolvedLinks = useResolvedLinksOf(souvenirs);

  const visible = useMemo(
    () => (souvenirs ?? []).filter((souvenir) => !favouritesOnly || souvenir.favourite),
    [souvenirs, favouritesOnly],
  );
  const groups = useMemo(() => groupByMonth(visible), [visible]);
  const openSheet = () => setSheetOpen(true);

  return (
    <HubPage
      titleKey="memories.title"
      tabs={SOUVENIRS_TABS}
      action={<AddSouvenirButton onClick={openSheet} />}
    >
      {souvenirs === undefined ? (
        <div aria-busy="true" className="min-h-40" />
      ) : souvenirs.length === 0 ? (
        <HubEmptyState messageKey="memories.list.empty" testId="memories-list-empty">
          <Button variant="secondary" onClick={openSheet} data-testid="souvenir-add-empty">
            {t("memories.add")}
          </Button>
        </HubEmptyState>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-sourdine" data-testid="souvenir-count">
              {tPlural("memories.list.count", visible.length)}
            </p>
            <FilterChip
              selected={favouritesOnly}
              onClick={() => setFavouritesOnly(!favouritesOnly)}
              data-testid="souvenir-filter-favourites"
            >
              {t("memories.list.favourites")}
            </FilterChip>
          </div>
          {groups.length === 0 ? (
            <p role="status" className="py-8 text-center text-sourdine">
              {t("memories.list.favouritesEmpty")}
            </p>
          ) : (
            groups.map((group) => (
              <section
                key={group.month}
                aria-labelledby={`souvenirs-${group.month}`}
                className="flex flex-col gap-3"
              >
                <h2
                  id={`souvenirs-${group.month}`}
                  className="flex items-baseline gap-2 text-lg font-extrabold"
                >
                  {capitalize(formatMonthYearFr(group.month))}
                  <span className="font-sans text-xs font-semibold text-sourdine">
                    {tPlural("memories.list.count", group.souvenirs.length)}
                  </span>
                </h2>
                <ul className="flex flex-col gap-3" data-testid="souvenir-list">
                  {group.souvenirs.map((souvenir) => (
                    <li key={souvenir.id}>
                      <SouvenirCard
                        souvenir={souvenir}
                        today={today}
                        resolvedLinks={resolvedLinks}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
      <SouvenirSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </HubPage>
  );
}
