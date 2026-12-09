"use client";

import { useState } from "react";

import type { DomainId } from "@/components/list-type-visual";
import { coverPlaceholderStyle } from "@/components/ui/cover-style";

/** s: rows, results and cards (34×51); m: detail hero (92×138). Always 2:3. */
type CoverSize = "s" | "m";

const SIZE: Record<CoverSize, { box: string; pad: string; text: string; spine: string }> = {
  s: {
    box: "h-[51px] w-[34px] rounded-[4px]",
    pad: "p-1",
    text: "text-[0.5rem] line-clamp-4",
    spine: "shadow-[inset_-3px_0_0_rgb(0_0_0/0.15)]",
  },
  m: {
    box: "h-[138px] w-[92px] rounded-lg",
    pad: "p-2",
    text: "text-sm line-clamp-6",
    spine: "shadow-[inset_-5px_0_0_rgb(0_0_0/0.15)]",
  },
};

export type CoverProps = {
  title: string;
  domain: DomainId;
  /**
   * Cover or poster URL, normally `coverPathFor(item)` (same origin, X2). The placeholder
   * (title on the domain colour) shows first and stays when there is no URL, while the image
   * loads, and when it fails (404, offline and never seen); the image fades in over it.
   */
  src?: string | null;
  size?: CoverSize;
  /** Hide from assistive tech when the title is already written next to the cover. */
  decorative?: boolean;
  className?: string;
};

/** The fetched cover over the placeholder: invisible until loaded, removed on error. */
function CoverImage({ src }: { src: string }) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  if (state === "failed") return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- same-origin /api/covers bytes, sized by the box
    <img
      ref={(img) => {
        // Already decoded (service-worker cache) before React attached onLoad.
        if (img?.complete && img.naturalWidth > 0) setState("loaded");
      }}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onLoad={() => setState("loaded")}
      onError={() => setState("failed")}
      className={`absolute inset-0 size-full object-cover motion-safe:transition-opacity motion-safe:duration-300 ${
        state === "loaded" ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}

/**
 * Book cover / film poster over a generated placeholder in the domain colour. The box is a
 * fixed 2:3 size, so loading never moves the layout (FR-040).
 */
export function Cover({
  title,
  domain,
  src,
  size = "s",
  decorative = true,
  className = "",
}: CoverProps) {
  const s = SIZE[size];
  const a11y = decorative
    ? ({ "aria-hidden": true } as const)
    : ({ role: "img", "aria-label": title } as const);

  return (
    <span
      {...a11y}
      className={`relative flex shrink-0 items-end overflow-hidden font-display leading-[1.1] font-bold ${s.box} ${s.pad} ${s.spine} ${className}`}
      style={coverPlaceholderStyle(domain)}
    >
      {/* French hyphenation (html lang="fr") instead of break-words, which split « Princ / e » mid-word. */}
      <span className={`hyphens-auto ${s.text}`}>{title}</span>
      {src ? <CoverImage key={src} src={src} /> : null}
    </span>
  );
}
