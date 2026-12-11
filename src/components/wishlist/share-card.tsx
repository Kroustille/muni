"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ShareSheet } from "@/components/wishlist/share-sheet";
import { useShareStatusLine } from "@/components/wishlist/share-status";
import { t } from "@/i18n";

/** Top of the « Pas chez moi » tab: the link's status in one line and « Partager la liste ». */
export function WishlistShareCard() {
  const { line, follow } = useShareStatusLine();
  const [open, setOpen] = useState(false);
  return (
    <Card
      as="section"
      padding="sm"
      aria-label={t("settings.wishlist.title")}
      className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2"
      data-testid="wishlist-share-card"
    >
      <p
        className="min-w-0 flex-1 basis-48 text-[0.8125rem] text-sourdine"
        data-testid="wishlist-share-line"
      >
        {line}
      </p>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setOpen(true)}
        data-testid="wishlist-share-open"
      >
        {t("wishlist.share.open")}
      </Button>
      <ShareSheet open={open} onClose={() => setOpen(false)} onViewChange={follow} />
    </Card>
  );
}
