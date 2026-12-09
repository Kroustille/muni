import { HubEmptyState, HubPage } from "@/components/memories/hub-page";
import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";

export default function ProgressionGoalsPage() {
  return (
    <HubPage titleKey="progression.title" tabs={SOUVENIRS_TABS}>
      <HubEmptyState messageKey="progression.goals.empty" testId="progression-goals-empty" />
    </HubPage>
  );
}
