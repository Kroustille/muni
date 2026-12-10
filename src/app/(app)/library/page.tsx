"use client";

import Link from "next/link";
import { HubLinkRow } from "@/components/hub/HubLinkRow";
import { useItemCounts } from "@/components/hub/use-item-counts";
import { LIST_TYPE_VISUAL } from "@/components/list-type-visual";
import { LIBRARY_ENTRIES, LIBRARY_SEARCH, type LibraryEntry } from "@/components/nav-config";
import type { ItemType } from "@/domain/item";
import { t, tPlural, type MessageKey } from "@/i18n";

const SearchIcon = LIBRARY_SEARCH.icon;

type EntryGroup = { groupKey?: MessageKey; entries: LibraryEntry[] };

/** Consecutive entries sharing a group heading (« Musique ») are listed together. */
function groupEntries(entries: readonly LibraryEntry[]): EntryGroup[] {
  const groups: EntryGroup[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last && entry.groupKey && last.groupKey === entry.groupKey) last.entries.push(entry);
    else groups.push({ groupKey: entry.groupKey, entries: [entry] });
  }
  return groups;
}

function statusLine(entry: LibraryEntry, counts: Record<ItemType, number> | null): string {
  if (!counts) return "";
  const count = counts[entry.itemType];
  return count === 0 ? t("library.empty") : tPlural(`library.count.${entry.key}`, count);
}

/** Bibliothèque: a search entry and every typed list with its count (016 ui-routes). */
export default function LibraryPage() {
  const counts = useItemCounts();

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 md:pt-8">
      <h1>{t("library.title")}</h1>
      <Link
        href={LIBRARY_SEARCH.href}
        data-testid="library-search"
        className="flex min-h-12 items-center gap-3 rounded-control border border-controle bg-carte px-3 text-sourdine transition-colors duration-150 hover:border-plume"
      >
        <SearchIcon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
        {t("library.search")}
      </Link>
      {groupEntries(LIBRARY_ENTRIES).map((group) => (
        <section
          key={group.entries[0]!.key}
          aria-label={group.groupKey ? t(group.groupKey) : undefined}
          className="flex flex-col gap-2"
        >
          {group.groupKey ? <h2 className="surtitre mt-2">{t(group.groupKey)}</h2> : null}
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {group.entries.map((entry) => (
              <li key={entry.key}>
                <HubLinkRow
                  href={entry.href}
                  label={t(entry.labelKey)}
                  hint={statusLine(entry, counts)}
                  icon={LIST_TYPE_VISUAL[entry.itemType].icon}
                  domain={LIST_TYPE_VISUAL[entry.itemType].domain}
                  testId={`library-entry-${entry.key}`}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
