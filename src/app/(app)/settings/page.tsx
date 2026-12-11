"use client";

import { OnThisDaySetting } from "@/components/memories/on-this-day-setting";
import { WishlistSettings } from "@/components/wishlist/wishlist-settings";
import { SignOutSetting } from "@/components/settings/sign-out-setting";
import { ThemeAppearanceSetting } from "@/components/theme/ThemeAppearanceSetting";
import { t } from "@/i18n";

export default function SettingsPage() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-4 md:max-w-2xl">
      <h1>{t("settings.title")}</h1>
      <ThemeAppearanceSetting />
      <OnThisDaySetting />
      <WishlistSettings />
      <SignOutSetting />
    </main>
  );
}
