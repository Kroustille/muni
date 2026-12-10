"use client";

import { safeExternalUrl } from "@/domain/external-url";
import { t } from "@/i18n";

export type ExternalLinkActionsProps = {
  spotifyUrl?: string | null;
  soundcloudUrl?: string | null;
};

function openUrl(url: string): void {
  // Last guard before the browser: only web addresses are ever opened.
  const safe = safeExternalUrl(url);
  if (safe !== null) window.open(safe, "_blank", "noopener,noreferrer");
}

export function ExternalLinkActions({ spotifyUrl, soundcloudUrl }: ExternalLinkActionsProps) {
  // A stored javascript: or data: URL (old data, a hand-made sync push) shows no button.
  const spotify = safeExternalUrl(spotifyUrl) ?? "";
  const soundcloud = safeExternalUrl(soundcloudUrl) ?? "";
  if (spotify === "" && soundcloud === "") return null;

  return (
    <div className="flex flex-wrap gap-2">
      {spotify !== "" ? (
        <button
          type="button"
          className="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm"
          onClick={() => openUrl(spotify)}
        >
          {t("music.external.openSpotify")}
        </button>
      ) : null}
      {soundcloud !== "" ? (
        <button
          type="button"
          className="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm"
          onClick={() => openUrl(soundcloud)}
        >
          {t("music.external.openSoundCloud")}
        </button>
      ) : null}
    </div>
  );
}
