import Link from "next/link";
import { domainColor, domainTint } from "@/components/list-type-visual";
import { LOOK_BACK_ENTRIES } from "@/components/nav-config";
import { t } from "@/i18n";

/**
 * « Regarder en arrière » on the Souvenirs hub (016 ui-routes, amended 2026-12-10): Récap and the
 * reading and film statistics as one row of compact tiles, so the fil de vie stays in view. A
 * phone shows the short label (« Lecture ») under the icon, so it holds at 320 px; the accessible
 * name is always the full one.
 */
export function LookBackSection() {
  return (
    <section aria-labelledby="look-back-title" className="flex flex-col gap-2">
      <h2 id="look-back-title" className="surtitre">
        {t("lookBack.title")}
      </h2>
      {/* Three across, or one per line when large text leaves a tile too narrow for its word. */}
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.25rem),1fr))] gap-2">
        {LOOK_BACK_ENTRIES.map(({ key, href, labelKey, shortLabelKey, icon: Icon, domain }) => (
          <li key={key} className="flex">
            <Link
              href={href}
              data-testid={`look-back-${key}`}
              aria-label={t(labelKey)}
              className="flex min-h-14 w-full min-w-0 flex-col items-start gap-1.5 rounded-card border border-trait bg-carte p-2.5 transition-colors duration-150 hover:border-sourdine md:flex-row md:items-center md:gap-2"
            >
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-[10px] ${domain ? "" : "bg-plume-pale text-plume"}`}
                style={
                  domain
                    ? { backgroundColor: domainTint(domain), color: domainColor(domain) }
                    : undefined
                }
              >
                <Icon className="size-[1.125rem]" strokeWidth={1.8} aria-hidden />
              </span>
              <span className="min-w-0 text-sm leading-tight font-semibold text-encre">
                <span className="md:hidden">{t(shortLabelKey)}</span>
                <span className="hidden md:inline">{t(labelKey)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
