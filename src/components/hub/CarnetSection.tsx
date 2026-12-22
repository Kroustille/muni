import Link from "next/link";
import { CARNET_ENTRIES } from "@/components/nav-config";
import { t } from "@/i18n";

/**
 * « Ton carnet » on the Souvenirs hub (017 ui-routes): Personnes and Lieux as two compact tiles,
 * next to « Regarder en arrière », so the fil de vie stays in view.
 */
export function CarnetSection() {
  return (
    <section aria-labelledby="carnet-title" className="flex flex-col gap-2">
      <h2 id="carnet-title" className="surtitre">
        {t("carnet.title")}
      </h2>
      {/* Two across, or one per line when large text leaves a tile too narrow for its word. */}
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2">
        {CARNET_ENTRIES.map(({ key, href, labelKey, icon: Icon }) => (
          <li key={key} className="flex">
            <Link
              href={href}
              data-testid={`carnet-${key}`}
              className="flex min-h-14 w-full min-w-0 items-center gap-2 rounded-card border border-trait bg-carte p-2.5 transition-colors duration-150 hover:border-sourdine"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-plume-pale text-plume">
                <Icon className="size-[1.125rem]" strokeWidth={1.8} aria-hidden />
              </span>
              <span className="min-w-0 text-sm leading-tight font-semibold text-encre">
                {t(labelKey)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
