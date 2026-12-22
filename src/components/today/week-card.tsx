import Link from "next/link";
import { ChevronRight } from "lucide-react";

import type { WeekSentence } from "@/application/today/week-sentence";
import { weekSentenceSegments } from "@/components/today/week-sentence-text";
import { t } from "@/i18n";

/** « Ta semaine » in one sentence (FR-042); the whole card opens the Fil de vie, on this week. */
export function WeekCard({ week }: { week: WeekSentence | null }) {
  if (week === null) return null;
  return (
    <Link
      href="/souvenirs"
      data-testid="today-week"
      className="group flex flex-col gap-1.5 rounded-card border border-trait bg-carte p-4 transition-colors duration-150 hover:border-controle"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="surtitre">{t("today.week.title")}</h2>
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-sourdine transition-transform duration-150 motion-safe:group-hover:translate-x-0.5"
          strokeWidth={2}
        />
      </div>
      <p className="text-[0.9375rem] leading-snug text-encre">
        {weekSentenceSegments(week).map((segment, index) =>
          segment.strong ? (
            <strong key={index} className="font-semibold">
              {segment.text}
            </strong>
          ) : (
            <span key={index}>{segment.text}</span>
          ),
        )}
        <span className="sr-only"> {t("today.week.link")}</span>
      </p>
    </Link>
  );
}
