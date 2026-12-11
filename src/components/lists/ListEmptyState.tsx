"use client";

import { LIST_TYPE_VISUAL } from "@/components/list-type-visual";
import { RavenIllustration } from "@/components/illustrations/RavenIllustration";
import type { ItemType } from "@/domain/item";
import { t, type MessageKey } from "@/i18n";

const EMPTY_MESSAGE_KEY: Record<ItemType, MessageKey> = {
  shopping: "list.empty.shopping",
  book: "list.empty.book",
  movie: "list.empty.movie",
  recipe: "list.empty.recipe",
  music_artist: "list.empty.music_artist",
  music_track: "list.empty.music_track",
  idea: "list.empty.idea",
};

export type ListEmptyStateProps = {
  itemType: ItemType;
  showRaven?: boolean;
  /** Override default empty-list copy (e.g. no search matches). */
  messageKey?: MessageKey;
  /** Hide the « add when you want » hint (empty tab or no match). */
  showHint?: boolean;
  testId?: string;
};

export function ListEmptyState({
  itemType,
  showRaven = true,
  messageKey,
  showHint = true,
  testId,
}: ListEmptyStateProps) {
  const { accentColor, accentSoft, icon: Icon } = LIST_TYPE_VISUAL[itemType];
  const message = t(messageKey ?? EMPTY_MESSAGE_KEY[itemType]);

  return (
    <div
      className="flex flex-col items-center gap-4 py-12 text-center"
      role="status"
      aria-label={message}
      data-testid={testId}
    >
      {showRaven ? <RavenIllustration className="h-14 w-14 text-sourdine" /> : null}
      <div
        className="flex size-12 items-center justify-center rounded-[10px]"
        style={{ backgroundColor: accentSoft }}
      >
        <Icon className="size-6" style={{ color: accentColor }} strokeWidth={1.75} aria-hidden />
      </div>
      <p className="max-w-sm text-base text-encre">{message}</p>
      {showHint ? <p className="max-w-sm text-sm text-sourdine">{t("list.empty.hint")}</p> : null}
    </div>
  );
}
