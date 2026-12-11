"use client";

import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { t } from "@/i18n";

/** « Abandonner les modifications ? »: asked when leaving edit mode with unsaved changes. */
export function DiscardSheet({
  open,
  onKeepEditing,
  onDiscard,
}: {
  open: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onKeepEditing}
      title={t("detail.discard.title")}
      testId="detail-discard-sheet"
      footer={
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button variant="secondary" fullWidth onClick={onKeepEditing}>
            {t("detail.discard.keep")}
          </Button>
          <Button variant="quiet" fullWidth className="text-sourdine" onClick={onDiscard}>
            {t("detail.discard.confirm")}
          </Button>
        </div>
      }
    >
      <p className="pb-2 text-sourdine">{t("detail.discard.body")}</p>
    </Sheet>
  );
}
