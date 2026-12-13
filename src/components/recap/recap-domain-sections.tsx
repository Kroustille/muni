"use client";

import Link from "next/link";
import {
  recapAchievementKey,
  type CompositionRecapSummary,
  type RecapDomainId,
  type RecapSection,
} from "@/domain/recap";
import type { RecapPeriodResolved } from "@/domain/recap";
import { CodeRecapSummaryLine } from "@/components/code-projects/code-recap-summary-line";
import { t, type MessageKey } from "@/i18n";
import { RecapCompositionSection } from "./recap-composition-section";
import { recapLineSubtitle } from "./recap-line-subtitle";

const SECTION_KEY: Record<RecapDomainId, MessageKey> = {
  book: "recap.section.book",
  movie: "recap.section.movie",
  music_track: "recap.section.music_track",
  recipe: "recap.section.recipe",
  fitness: "recap.section.fitness",
  plants: "recap.section.plants",
  code: "recap.section.code",
};

type RecapDomainSectionsProps = {
  sections: RecapSection[];
  yearGranularity: boolean;
  /** The period shown, for the « Code » summary line (020 FR-026). */
  period?: RecapPeriodResolved;
  /** 022 US6: the « Composition » summary, shown in the Musique section. */
  composition?: CompositionRecapSummary;
};

export function RecapDomainSections({
  sections,
  yearGranularity,
  period,
  composition,
}: RecapDomainSectionsProps) {
  return (
    <div className="flex flex-col gap-6">
      {sections.map((section) => (
        <section key={section.domainId} aria-label={t(SECTION_KEY[section.domainId])}>
          <h2 className="mb-2 text-lg font-medium">
            {t(SECTION_KEY[section.domainId])} ({section.count})
          </h2>
          {section.domainId === "code" && period ? (
            <CodeRecapSummaryLine lines={section.achievements} period={period} />
          ) : null}
          {section.domainId === "music_track" && composition ? (
            <RecapCompositionSection summary={composition} />
          ) : null}
          <ul className="flex flex-col gap-2">
            {section.achievements.map((achievement) => {
              const subtitle = recapLineSubtitle(achievement, yearGranularity);
              const content = (
                <>
                  <span className="font-medium">{achievement.title}</span>
                  <span className="mt-0.5 block text-sm text-sourdine">{subtitle}</span>
                </>
              );
              return (
                <li
                  key={recapAchievementKey(achievement)}
                  className="rounded-xl border border-trait bg-carte px-3 py-2"
                >
                  {achievement.deepLinkHref ? (
                    <Link href={achievement.deepLinkHref} className="block hover:underline">
                      {content}
                    </Link>
                  ) : (
                    content
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function RecapEmptyState() {
  return (
    <p className="rounded-xl border border-trait bg-carte px-4 py-6 text-center text-sourdine">
      {t("recap.empty")}
    </p>
  );
}
