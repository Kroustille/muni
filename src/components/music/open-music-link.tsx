"use client";

import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { safeExternalUrl } from "@/domain/external-url";
import { t } from "@/i18n";

function openUrl(url: string): void {
  // Last guard before the browser: only web addresses are ever opened.
  const safe = safeExternalUrl(url);
  if (safe !== null) window.open(safe, "_blank", "noopener,noreferrer");
}

/** « Ouvrir » beside the name of the service. Nothing for an address that isn't of the web. */
export function OpenMusicLink({ url, label }: { url: string | null; label: string }) {
  if (safeExternalUrl(url) === null) return null;
  return (
    <Button
      variant="quiet"
      size="sm"
      className="-ml-3"
      aria-label={label}
      onClick={() => openUrl(url!)}
    >
      <ExternalLink className="size-4" strokeWidth={1.75} aria-hidden />
      {t("music.external.open")}
    </Button>
  );
}
