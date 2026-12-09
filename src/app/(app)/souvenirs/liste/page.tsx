import { HubEmptyState, HubPage } from "@/components/memories/hub-page";
import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";

export default function SouvenirsListPage() {
  return (
    <HubPage titleKey="memories.title" tabs={SOUVENIRS_TABS}>
      <HubEmptyState messageKey="memories.list.empty" testId="memories-list-empty" />
    </HubPage>
  );
}
