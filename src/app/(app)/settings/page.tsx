"use client";

import Link from "next/link";

import { OnThisDaySetting } from "@/components/memories/on-this-day-setting";
import { WishlistSettings } from "@/components/wishlist/wishlist-settings";
import { SignOutSetting } from "@/components/settings/sign-out-setting";
import { ThemeAppearanceSetting } from "@/components/theme/ThemeAppearanceSetting";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

export default function SettingsPage() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-4 md:max-w-2xl">
      <h1>{t("settings.title")}</h1>
      <ThemeAppearanceSetting />
      <OnThisDaySetting />
      <WishlistSettings />
      {/* 028 T2822: the owner's five-minute trial on the installed app; T2832 removes it. */}
      <Link href="/settings/essai-saisie" className={buttonClasses({ variant: "secondary" })}>
        {t("edit.trial.title")}
      </Link>
      <SignOutSetting />
    </main>
  );
}
