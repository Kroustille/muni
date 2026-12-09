"use client";

import Link from "next/link";
import { HubLinkRow } from "@/components/hub/HubLinkRow";
import { useItemCounts } from "@/components/hub/use-item-counts";
import { LIST_TYPE_VISUAL } from "@/components/list-type-visual";
import { LIBRARY_ENTRIES, LIBRARY_INSIGHTS } from "@/components/nav-config";
import { t } from "@/i18n";

/** "Bibliothèque": every typed list with its count, plus reading and watching statistics (016). */
export default function LibraryPage() {
  const counts = useItemCounts();

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:pt-8">
      <h1>{t("library.title")}</h1>
      <section aria-label={t("library.lists")} className="flex flex-col gap-2">
        <h2 className="surtitre">{t("library.lists")}</h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {LIBRARY_ENTRIES.map(({ href, labelKey, itemType }) => {
            const { icon: Icon, accentColor, accentSoft } = LIST_TYPE_VISUAL[itemType];
            const count = counts?.[itemType];
            return (
              <li key={href}>
                <Link
                  href={href}
                  className="flex min-h-28 flex-col justify-between gap-3 rounded-card border border-trait bg-carte p-3 transition-colors duration-150 hover:border-sourdine"
                  data-testid={`library-card-${itemType}`}
                >
                  <span
                    className="flex size-10 items-center justify-center rounded-xl"
                    style={{ backgroundColor: accentSoft, color: accentColor }}
                  >
                    <Icon className="size-5" strokeWidth={1.8} aria-hidden />
                  </span>
                  <span className="flex flex-col">
                    <span className="font-display text-2xl leading-none font-extrabold tabular-nums text-encre">
                      {count ?? "–"}
                    </span>
                    <span className="mt-1 font-semibold text-encre">{t(labelKey)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-label={t("library.insights.title")} className="flex flex-col gap-2">
        <h2 className="surtitre">{t("library.insights.title")}</h2>
        <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {LIBRARY_INSIGHTS.map((entry) => (
            <li key={entry.href}>
              <HubLinkRow
                href={entry.href}
                label={t(entry.labelKey)}
                hint={t(entry.hintKey)}
                icon={entry.icon}
                domain={entry.domain}
              />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
