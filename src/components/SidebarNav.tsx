"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
  LIST_TYPE_VISUAL,
  domainColor,
  domainTint,
  type DomainId,
} from "@/components/list-type-visual";
import {
  LIBRARY_ENTRIES,
  LIBRARY_NAV,
  MEMORIES_NAV,
  MORE_ENTRIES,
  MORE_NAV,
  TODAY_NAV,
  type NavDestination,
} from "@/components/nav-config";
import { itemTypeFromPath } from "@/components/quick-add/item-type-from-path";
import { BrandMark } from "@/components/BrandMark";
import { useQuickAdd } from "@/components/quick-add/quick-add-context";
import { SyncStatus } from "@/components/SyncStatus";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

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

function TopLink({ destination, pathname }: { destination: NavDestination; pathname: string }) {
  const { href, labelKey, icon: Icon, match } = destination;
  const active = match(pathname);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={linkClasses(active)}>
      <span className="flex size-7 shrink-0 items-center justify-center">
        <Icon className="size-5" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
      </span>
      {t(labelKey)}
    </Link>
  );
}

function Section({
  destination,
  pathname,
  children,
}: {
  destination: NavDestination;
  pathname: string;
  children: ReactNode;
}) {
  const active = pathname === destination.href;
  return (
    <div className="flex flex-col gap-0.5">
      <Link
        href={destination.href}
        aria-current={active ? "page" : undefined}
        className={`surtitre flex min-h-9 items-center rounded-control px-2.5 hover:text-encre ${
          active ? "text-plume!" : ""
        }`}
      >
        {t(destination.labelKey)}
      </Link>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </div>
  );
}

/**
 * Desktop navigation (016 ui-routes): Ajouter, Aujourd'hui, Bibliothèque with its lists, Souvenirs,
 * then the Plus entries flattened (activities, récap and statistics, Recherche, Réglages).
 */
export function SidebarNav() {
  const pathname = usePathname();
  const { openQuickAdd } = useQuickAdd();
  const presetType = itemTypeFromPath(pathname);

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
        <TopLink destination={TODAY_NAV} pathname={pathname} />
        <Section destination={LIBRARY_NAV} pathname={pathname}>
          {LIBRARY_ENTRIES.map(({ href, labelKey, itemType, match }) => {
            const active = match(pathname);
            const visual = LIST_TYPE_VISUAL[itemType];
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={linkClasses(active)}
                >
                  <IconChip icon={visual.icon} domain={visual.domain} />
                  <span className="min-w-0 py-1 leading-tight">{t(labelKey)}</span>
                </Link>
              </li>
            );
          })}
        </Section>
        <TopLink destination={MEMORIES_NAV} pathname={pathname} />
        <Section destination={MORE_NAV} pathname={pathname}>
          {MORE_ENTRIES.map(({ href, labelKey, icon, domain, match }) => {
            const active = match(pathname);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={linkClasses(active)}
                >
                  <IconChip icon={icon} domain={domain} />
                  <span className="min-w-0 py-1 leading-tight">{t(labelKey)}</span>
                </Link>
              </li>
            );
          })}
        </Section>
      </nav>
      <SyncStatus placement="sidebar" />
    </aside>
  );
}
