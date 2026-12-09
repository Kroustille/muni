"use client";

import type { LucideIcon } from "lucide-react";

import {
  domainColor,
  FEATURE_VISUAL,
  LIST_TYPE_VISUAL,
  type DomainId,
} from "@/components/list-type-visual";
import { useQuickAdd, type QuickAddPreset } from "@/components/quick-add/quick-add-context";
import { Card } from "@/components/ui/Card";
import { filterChipClasses } from "@/components/ui/chip-styles";
import { t, type MessageKey } from "@/i18n";

type WelcomeChip = {
  preset: QuickAddPreset;
  labelKey: MessageKey;
  domain: DomainId;
  icon: LucideIcon;
};

const CHIPS: WelcomeChip[] = [
  { preset: "book", labelKey: "today.welcome.book", ...LIST_TYPE_VISUAL.book },
  { preset: "movie", labelKey: "today.welcome.movie", ...LIST_TYPE_VISUAL.movie },
  { preset: "souvenir", labelKey: "today.welcome.souvenir", ...FEATURE_VISUAL.souvenirs },
  { preset: "shopping", labelKey: "today.welcome.shopping", ...LIST_TYPE_VISUAL.shopping },
];

/**
 * New account (FR-044): instead of empty blocks, a few words and example chips that open
 * quick-add on the matching chip.
 */
export function WelcomeCard() {
  const { openQuickAdd } = useQuickAdd();
  return (
    <Card
      as="section"
      data-testid="today-welcome"
      aria-labelledby="today-welcome-title"
      className="flex flex-col gap-3 bg-[linear-gradient(160deg,var(--aube-pale),var(--carte)_70%)]"
    >
      <h2 id="today-welcome-title">{t("today.welcome.title")}</h2>
      <p className="text-[0.9375rem] leading-snug text-encre">{t("today.welcome.text")}</p>
      <ul aria-label={t("today.welcome.chips")} className="flex flex-wrap gap-2">
        {CHIPS.map(({ preset, labelKey, domain, icon: Icon }) => (
          <li key={preset}>
            <button
              type="button"
              data-testid={`today-welcome-chip-${preset}`}
              onClick={() => openQuickAdd(preset)}
              className={filterChipClasses(false)}
            >
              <Icon
                aria-hidden
                className="size-4 shrink-0"
                strokeWidth={2}
                style={{ color: domainColor(domain) }}
              />
              {t(labelKey)}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
