import type { Metadata, MetadataRoute } from "next";

/*
 * Muni's icons, rendered into public/ from assets/brand/ by scripts/dev/render-icons.mjs.
 * They are plain public files rather than the app/ icon file conventions: iOS and browsers
 * probe /favicon.ico and /apple-touch-icon.png at the root, and the sign-in mail embeds
 * /icons/icon-192.png, so these URLs must never move or carry a hash.
 */

/** The app icon's rounded tile (also the SVG favicon), shown as the brand mark in the app. */
export const BRAND_MARK_SRC = "/icon.svg";

/** Embedded by the sign-in mail as `${APP_URL}/icons/icon-192.png`. */
export const MAIL_ICON_PATH = "/icons/icon-192.png";

/** `<link>` tags of the root layout. */
export const ICON_LINKS = {
  icon: [
    // "32x32" rather than "any": with "any", Chrome picks the ICO over the SVG.
    { url: "/favicon.ico", sizes: "32x32" },
    { url: BRAND_MARK_SRC, type: "image/svg+xml" },
  ],
  // Opaque 180 px square: iOS rounds the corners itself and paints transparency black.
  apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
} satisfies Metadata["icons"];

/** Web app manifest icons: rounded tiles for "any", a full-bleed square for "maskable". */
export const MANIFEST_ICONS = [
  { src: BRAND_MARK_SRC, sizes: "any", type: "image/svg+xml", purpose: "any" },
  { src: MAIL_ICON_PATH, sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
] satisfies MetadataRoute.Manifest["icons"];
