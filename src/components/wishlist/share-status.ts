"use client";

import { useCallback, useEffect, useState } from "react";

import type { ShareView } from "@/application/wishlist/wishlist-share-client";
import { deviceShareClock, shareStatusLine } from "@/components/wishlist/share-labels";
import { getWishlistShareClient } from "@/composition/client";
import { t } from "@/i18n";

/**
 * The link's status line for the card and Réglages: read once on mount, then updated by the share
 * sheet. Only the line is kept — never the URL that came with the status.
 */
export function useShareStatusLine(): { line: string; follow: (view: ShareView) => void } {
  const [line, setLine] = useState(() => t("wishlist.share.card.none"));
  const follow = useCallback((view: ShareView) => {
    setLine(shareStatusLine(view, deviceShareClock()));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getWishlistShareClient()
      .then((client) => client.status())
      .then((view) => {
        if (!cancelled) follow(view);
      });
    return () => {
      cancelled = true;
    };
  }, [follow]);

  return { line, follow };
}
