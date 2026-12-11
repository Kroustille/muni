"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ShareSheet } from "@/components/wishlist/share-sheet";
import { useShareStatusLine } from "@/components/wishlist/share-status";
import { t } from "@/i18n";

/** Réglages › « Liste d'envies » (018): the link's status line and « Gérer le lien ». */
export function WishlistSettings() {
  const { line, follow } = useShareStatusLine();
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby="settings-wishlist-heading" data-testid="settings-wishlist-share">
      <h2 id="settings-wishlist-heading" className="surtitre mb-2">
        {t("settings.wishlist.title")}
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-card border border-trait bg-carte p-4">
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
          data-testid="settings-wishlist-manage"
        >
          {t("settings.wishlist.manage")}
        </Button>
      </div>
      <ShareSheet open={open} onClose={() => setOpen(false)} onViewChange={follow} />
    </section>
  );
}
