import { rowMetaParts } from "@/application/lists/list-view";
import { toLocalDateKey } from "@/application/shared/activity-days";
import type { IdeaStatus, Item, ItemStatus } from "@/domain/item";
import { t, type MessageKey } from "@/i18n";
import { formatDaysAgoFr } from "@/i18n/format";

/** 021 idea page (ui-routes « Idea page »): its state, dates and actions. */

/** The idea's state; an idea stored without one is open. */
export function ideaState(item: Pick<Item, "status">): IdeaStatus {
  return item.status === "realized" || item.status === "archived" ? item.status : "open";
}

/** « Notée hier », then « Réalisée … » or « Archivée … » from the state's stamp. */
export function ideaPageDates(item: Item, timeZone: string, todayKey: string): string[] {
  const noted = toLocalDateKey(item.createdAt, timeZone) ?? item.createdAt.slice(0, 10);
  const lines = [t("ideas.page.noted", { when: formatDaysAgoFr(noted, todayKey) })];
  const [part] = rowMetaParts(item, null, timeZone);
  if (part?.kind === "idea" && part.state !== "noted") {
    const key: MessageKey =
      part.state === "realized" ? "ideas.page.realized" : "ideas.page.archived";
    lines.push(t(key, { when: formatDaysAgoFr(part.date, todayKey) }));
  }
  return lines;
}

export type IdeaAction = {
  to: IdeaStatus;
  /** The first action is the screen's secondary button, the other a quiet one. */
  variant: "secondary" | "quiet";
  testId: string;
  label: string;
};

const REALIZE = {
  to: "realized",
  testId: "idea-realize",
  labelKey: "ideas.action.realize",
} as const;
const ARCHIVE = {
  to: "archived",
  testId: "idea-archive",
  labelKey: "ideas.action.archive",
} as const;
const REOPEN = { to: "open", testId: "idea-reopen", labelKey: "ideas.action.reopen" } as const;

/** Open → Réalisée + Archiver; réalisée → Rouvrir + Archiver; archivée → Rouvrir + Réalisée. */
export function ideaActions(status: ItemStatus | null): IdeaAction[] {
  const state = ideaState({ status });
  const pair =
    state === "open"
      ? [REALIZE, ARCHIVE]
      : state === "realized"
        ? [REOPEN, ARCHIVE]
        : [REOPEN, REALIZE];
  return pair.map(({ labelKey, ...action }, index) => ({
    ...action,
    variant: index === 0 ? "secondary" : "quiet",
    label: t(labelKey),
  }));
}
