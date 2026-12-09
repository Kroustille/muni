"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { OnThisDaySetting } from "@/components/memories/on-this-day-setting";
import { ThemeAppearanceSetting } from "@/components/theme/ThemeAppearanceSetting";
import { getSessionUseCases } from "@/composition/client";
import { t } from "@/i18n";

export default function SettingsPage() {
  const router = useRouter();

  async function onSignOut() {
    const session = await getSessionUseCases();
    await session.signOut();
    router.replace("/sign-in");
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-4 md:max-w-2xl">
      <h1>{t("settings.title")}</h1>
      <ThemeAppearanceSetting />
      <OnThisDaySetting />
      <Button type="button" variant="secondary" onClick={() => void onSignOut()}>
        {t("settings.signOut")}
      </Button>
    </main>
  );
}
