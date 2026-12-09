import { MUSIC_PRACTICE_TABS } from "@/components/hub-tabs-config";
import { HubTabs } from "@/components/HubTabs";

export default function MusicPracticeLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4 p-4">
      <HubTabs
        tabs={MUSIC_PRACTICE_TABS}
        labelKey="musicPractice.nav"
        testId="music-practice-tabs"
      />
      {children}
    </div>
  );
}
