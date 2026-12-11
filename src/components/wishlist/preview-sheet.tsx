"use client";

import { useEffect, useState } from "react";

import type { WishlistPreview } from "@/application/wishlist/wishlist-share-client";
import { Cover } from "@/components/ui/Cover";
import { Sheet } from "@/components/ui/Sheet";
import { getWishlistShareClient } from "@/composition/client";
import { coverRequestPath } from "@/domain/cover-key";
import { wishlistCoverKey, type WishlistEntry } from "@/domain/wishlist";
import { t, tPlural } from "@/i18n";

/**
 * « Ce que voient tes proches » (018 ui-routes § Preview sheet): the public page's projection
 * and order, computed from the device's own items, so it works offline. Covers come through the
 * app's own cover route.
 */
export function PreviewSheet({
  open,
  onClose,
  displayName,
}: {
  open: boolean;
  onClose: () => void;
  /** The link's name, or null when there is no link yet. */
  displayName: string | null;
}) {
  const [preview, setPreview] = useState<WishlistPreview | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getWishlistShareClient()
      .then((client) => client.preview())
      .then((next) => {
        if (!cancelled) setPreview(next);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("wishlist.preview.title")}
      testId="wishlist-preview-sheet"
    >
      <div className="flex flex-col gap-3 pb-2">
        <div>
          <p className="font-display text-xl font-extrabold">
            {displayName ?? t("wishlist.share.name.default")}
          </p>
          {preview !== null ? (
            <p className="text-[0.8125rem] text-sourdine" data-testid="wishlist-preview-count">
              {tPlural("wishlist.public.count", preview.entries.length)}
            </p>
          ) : null}
        </div>
        {preview?.pending ? (
          <p className="text-[0.8125rem] text-sourdine" data-testid="wishlist-preview-pending">
            {t("wishlist.preview.pending")}
          </p>
        ) : null}
        {preview !== null && preview.entries.length === 0 ? (
          <p className="text-sourdine">{t("wishlist.public.empty")}</p>
        ) : null}
        {preview !== null && preview.entries.length > 0 ? (
          <ul className="flex flex-col gap-2" data-testid="wishlist-preview-list">
            {preview.entries.map((entry, index) => (
              <PreviewEntry key={`${entry.title}-${index}`} entry={entry} />
            ))}
          </ul>
        ) : null}
      </div>
    </Sheet>
  );
}

function PreviewEntry({ entry }: { entry: WishlistEntry }) {
  const key = wishlistCoverKey(entry, "s");
  const edition = [entry.edition.publisher, entry.edition.year]
    .filter((part) => part !== null)
    .join(" · ");
  return (
    <li
      className="flex items-start gap-3 rounded-card border border-trait bg-brume p-3"
      data-testid="wishlist-preview-entry"
    >
      <Cover
        title={entry.title}
        domain="book"
        src={key === null ? null : coverRequestPath(key)}
        decorative
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="font-semibold break-words">{entry.title}</p>
        {entry.author !== null ? <p className="text-[0.9375rem]">{entry.author}</p> : null}
        {edition !== "" ? <p className="text-[0.8125rem] text-sourdine">{edition}</p> : null}
        {entry.isbn !== null ? (
          <p className="text-[0.8125rem] text-sourdine tabular-nums select-all">
            {t("wishlist.public.isbn").replace("{isbn}", entry.isbn)}
          </p>
        ) : null}
      </div>
    </li>
  );
}
