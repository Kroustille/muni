"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BOTTOM_NAV_END, BOTTOM_NAV_START, type NavDestination } from "@/components/nav-config";
import { itemTypeFromPath } from "@/components/quick-add/item-type-from-path";
import { useQuickAdd } from "@/components/quick-add/quick-add-context";
import { t } from "@/i18n";

function NavSlot({ destination, pathname }: { destination: NavDestination; pathname: string }) {
  const { href, labelKey, icon: Icon, match } = destination;
  const active = match(pathname);
  return (
    <li className="flex h-full min-w-0">
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={`flex w-full min-w-0 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold ${
          active ? "text-encre" : "text-sourdine"
        }`}
      >
        <span
          className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150 ${
            active ? "bg-plume-pale text-plume" : ""
          }`}
        >
          <Icon className="size-5" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
        </span>
        <span className="max-w-full truncate px-0.5">{t(labelKey)}</span>
      </Link>
    </li>
  );
}

/** Mobile tab bar: Aujourd'hui · Bibliothèque · (+) · Souvenirs · Plus, above the home indicator. */
export function BottomNav() {
  const pathname = usePathname();
  const { openQuickAdd } = useQuickAdd();
  const presetType = itemTypeFromPath(pathname);

  return (
    <nav
      aria-label={t("nav.bottom")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-trait bg-carte pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-xl grid-cols-5 items-stretch">
        {BOTTOM_NAV_START.map((destination) => (
          <NavSlot key={destination.href} destination={destination} pathname={pathname} />
        ))}
        <li className="flex items-center justify-center">
          <button
            type="button"
            data-testid="nav-quick-add"
            aria-label={t("nav.quickAdd")}
            className="flex size-12 items-center justify-center rounded-[0.95rem] bg-aube text-sur-aube shadow-aube transition-transform duration-150 active:scale-95"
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
