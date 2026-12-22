"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BOTTOM_NAV_END, BOTTOM_NAV_START, type NavDestination } from "@/components/nav-config";
import { useBottomNavHidden } from "@/components/nav-visibility";
import { itemTypeFromPath } from "@/components/quick-add/item-type-from-path";
import { useQuickAdd } from "@/components/quick-add/quick-add-context";
import { SyncStatus } from "@/components/SyncStatus";
import { t } from "@/i18n";

function NavSlot({ destination, pathname }: { destination: NavDestination; pathname: string }) {
  const { href, labelKey, icon: Icon, testId, match } = destination;
  const active = match(pathname);
  return (
    <li className="flex h-full min-w-0">
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        data-testid={testId}
        className={`flex w-full min-w-0 flex-col items-center justify-center gap-0.5 text-[min(0.6875rem,3.5vw)] font-semibold ${
          active ? "text-encre" : "text-sourdine"
        }`}
      >
        <span
          className={`flex h-7 w-full max-w-12 items-center justify-center rounded-full transition-colors duration-150 ${
            active ? "bg-plume-pale" : ""
          }`}
        >
          <Icon className="size-6" strokeWidth={active ? 2.1 : 1.75} aria-hidden />
        </span>
        {/* Never truncated (ui-routes: labels whole at 320 px). */}
        <span className="whitespace-nowrap max-[22.5rem]:tracking-[-0.03em]">{t(labelKey)}</span>
      </Link>
    </li>
  );
}

/** Mobile tab bar: Aujourd'hui · Bibliothèque · (+) · Souvenirs · Pratiques, above the home indicator. */
export function BottomNav() {
  const pathname = usePathname();
  const { openQuickAdd } = useQuickAdd();
  const presetType = itemTypeFromPath(pathname);
  const hidden = useBottomNavHidden();

  if (hidden) return null;

  return (
    <nav
      aria-label={t("nav.bottom")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-trait bg-carte pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:hidden"
    >
      {/* « Hors ligne », « Synchronisation… »: a line of the bar itself, never over the page. */}
      <SyncStatus placement="bar" />
      {/* Slots at least as wide as their label (« Bibliothèque » at 320 px), the + its 48 px tile.
          Large text grows them while the five fit: past a share of the screen, labels and tile
          stop growing, so no slot is ever pushed off it. */}
      <ul className="mx-auto grid h-16 max-w-xl grid-cols-[repeat(2,minmax(max-content,1fr))_min(3.25rem,16.25vw)_repeat(2,minmax(max-content,1fr))] items-stretch">
        {BOTTOM_NAV_START.map((destination) => (
          <NavSlot key={destination.href} destination={destination} pathname={pathname} />
        ))}
        <li className="flex items-center justify-center">
          <button
            type="button"
            data-testid="nav-quick-add"
            data-variant="primary"
            aria-label={t("nav.quickAdd")}
            className="flex size-[min(3rem,15vw)] items-center justify-center rounded-[15px] bg-aube text-sur-aube shadow-aube transition-transform duration-150 active:scale-95"
            onClick={() => openQuickAdd(presetType ?? undefined)}
          >
            <Plus className="size-6" strokeWidth={2.4} aria-hidden />
          </button>
        </li>
        {BOTTOM_NAV_END.map((destination) => (
          <NavSlot key={destination.href} destination={destination} pathname={pathname} />
        ))}
      </ul>
    </nav>
  );
}
