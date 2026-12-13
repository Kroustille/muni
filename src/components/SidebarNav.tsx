"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus, type LucideIcon } from "lucide-react";
import {
  LIST_TYPE_VISUAL,
  domainColor,
  domainTint,
  type DomainId,
} from "@/components/list-type-visual";
import {
  CARNET_ENTRIES,
  LIBRARY_ENTRIES,
  LIBRARY_NAV,
  LIBRARY_SEARCH,
  LOOK_BACK_ENTRIES,
  MEMORIES_NAV,
  PRACTICE_ENTRIES,
  PRACTICES_NAV,
  SETTINGS_LINK,
  TODAY_NAV,
  type NavDestination,
} from "@/components/nav-config";
import { itemTypeFromPath } from "@/components/quick-add/item-type-from-path";
import { BrandMark } from "@/components/BrandMark";
import { useQuickAdd } from "@/components/quick-add/quick-add-context";
import { SyncStatus } from "@/components/SyncStatus";
import { buttonClasses } from "@/components/ui/button-styles";
import { t, type MessageKey } from "@/i18n";

function linkClasses(active: boolean): string {
  return `flex min-h-10 items-center gap-3 rounded-control px-2.5 text-sm ${
    active ? "bg-plume-pale font-semibold text-plume" : "text-encre hover:bg-brume"
  }`;
}

function IconChip({ icon: Icon, domain }: { icon: LucideIcon; domain?: DomainId }) {
  return (
    <span
      className={`flex size-7 shrink-0 items-center justify-center rounded-[8px] ${domain ? "" : "bg-brume text-sourdine"}`}
      style={domain ? { backgroundColor: domainTint(domain) } : undefined}
    >
      <Icon
        className="size-4"
        style={domain ? { color: domainColor(domain) } : undefined}
        strokeWidth={1.8}
        aria-hidden
      />
    </span>
  );
}

/** A section's own entry: a link with its icon chip, active on its route and below. */
type SectionEntry = {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  domain?: DomainId;
  match: (pathname: string) => boolean;
};

function TopLink({ destination, active }: { destination: NavDestination; active: boolean }) {
  const { href, labelKey, icon: Icon } = destination;
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={linkClasses(active)}>
      <span className="flex size-7 shrink-0 items-center justify-center">
        <Icon className="size-5" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
      </span>
      {t(labelKey)}
    </Link>
  );
}

/**
 * A slot as a heading link over its entries. The most specific link is the active one: an
 * entry on its own route, else the heading anywhere else in the slot (`/souvenirs/liste`).
 */
function Section({
  destination,
  entries,
  pathname,
}: {
  destination: NavDestination;
  entries: readonly SectionEntry[];
  pathname: string;
}) {
  const activeEntry = entries.find((entry) => entry.match(pathname));
  const headingActive = !activeEntry && destination.match(pathname);
  return (
    <div className="flex flex-col gap-0.5">
      <Link
        href={destination.href}
        aria-current={headingActive ? "page" : undefined}
        className={`surtitre flex min-h-9 items-center rounded-control px-2.5 hover:text-encre ${
          headingActive ? "text-plume!" : ""
        }`}
      >
        {t(destination.labelKey)}
      </Link>
      <ul className="flex flex-col gap-0.5">
        {entries.map((entry) => {
          const active = entry === activeEntry;
          return (
            <li key={entry.href}>
              <Link
                href={entry.href}
                aria-current={active ? "page" : undefined}
                className={linkClasses(active)}
              >
                <IconChip icon={entry.icon} domain={entry.domain} />
                <span className="min-w-0 py-1 leading-tight">{t(entry.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const LIBRARY_SECTION: readonly SectionEntry[] = [
  LIBRARY_SEARCH,
  ...LIBRARY_ENTRIES.map(({ href, labelKey, itemType, match }) => ({
    href,
    labelKey,
    match,
    icon: LIST_TYPE_VISUAL[itemType].icon,
    domain: LIST_TYPE_VISUAL[itemType].domain,
  })),
];

const SettingsIcon = SETTINGS_LINK.icon;

/**
 * Desktop navigation (016 ui-routes, amended 2026-12-10), the bar's tree: Ajouter, Aujourd'hui,
 * Bibliothèque (Recherche and the lists), Souvenirs (« Regarder en arrière »), Pratiques; Réglages
 * sits quietly at the foot, above the sync status line.
 */
export function SidebarNav() {
  const pathname = usePathname();
  const { openQuickAdd } = useQuickAdd();
  const presetType = itemTypeFromPath(pathname);
  const settingsActive = SETTINGS_LINK.match(pathname);

  return (
    <aside
      className="sticky top-safe hidden h-safe-dvh w-60 shrink-0 flex-col border-r border-trait bg-carte md:flex"
      aria-label={t("nav.sidebar")}
    >
      <div className="flex flex-col gap-4 px-3 pt-5 pb-4">
        <BrandMark size="md" className="px-2.5" />
        <button
          type="button"
          data-testid="sidebar-quick-add"
          data-variant="primary"
          className={buttonClasses({ fullWidth: true })}
          onClick={() => openQuickAdd(presetType ?? undefined)}
        >
          <Plus className="size-5" strokeWidth={2.4} aria-hidden />
          {t("nav.quickAdd")}
        </button>
      </div>
      <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 pb-6">
        {/* Réglages is Aujourd'hui's on the bar; here its own link at the foot says where you are. */}
        <TopLink destination={TODAY_NAV} active={TODAY_NAV.match(pathname) && !settingsActive} />
        <Section destination={LIBRARY_NAV} entries={LIBRARY_SECTION} pathname={pathname} />
        <Section
          destination={MEMORIES_NAV}
          entries={[...LOOK_BACK_ENTRIES, ...CARNET_ENTRIES]}
          pathname={pathname}
        />
        <Section destination={PRACTICES_NAV} entries={PRACTICE_ENTRIES} pathname={pathname} />
      </nav>
      <div className="border-t border-trait px-3 py-2">
        <Link
          href={SETTINGS_LINK.href}
          data-testid="sidebar-settings"
          aria-current={settingsActive ? "page" : undefined}
          className={`flex min-h-10 items-center gap-3 rounded-control px-2.5 text-sm ${
            settingsActive
              ? "bg-plume-pale font-semibold text-plume"
              : "text-sourdine hover:bg-brume hover:text-encre"
          }`}
        >
          <span className="flex size-7 shrink-0 items-center justify-center">
            <SettingsIcon className="size-5" strokeWidth={1.8} aria-hidden />
          </span>
          {t(SETTINGS_LINK.labelKey)}
        </Link>
      </div>
      <SyncStatus placement="sidebar" />
    </aside>
  );
}
