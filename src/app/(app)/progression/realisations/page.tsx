import { HubEmptyState, HubPage } from "@/components/memories/hub-page";
import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";

export default function ProgressionAchievementsPage() {
  return (
    <HubPage titleKey="progression.title" tabs={SOUVENIRS_TABS}>
      <HubEmptyState
        messageKey="progression.achievements.empty"
        testId="progression-achievements-empty"
      />
    </HubPage>
  );
}
