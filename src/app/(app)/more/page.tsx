import { HubLinkRow } from "@/components/hub/HubLinkRow";
import { MORE_GROUPS } from "@/components/nav-config";
import { t } from "@/i18n";

/** Plus: daily activities, looking back (récap, statistics) and Muni itself (016 ui-routes). */
export default function MorePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:pt-8">
      <h1>{t("more.title")}</h1>
      {MORE_GROUPS.map((group) => (
        <section
          key={group.labelKey}
          aria-label={t(group.labelKey)}
          className="flex flex-col gap-2"
        >
          <h2 className="surtitre">{t(group.labelKey)}</h2>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {group.entries.map((entry) => (
              <li key={entry.key}>
                <HubLinkRow
                  testId={`more-entry-${entry.key}`}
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
      ))}
    </main>
  );
}
