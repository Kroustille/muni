import type { MetadataRoute } from "next";
import fr from "@/i18n/fr.json";

/** Aube palette (016): the status bar blends into the brume page ground. */
const AUBE_BRUME = "#f4f3f8";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: fr["app.name"],
    short_name: fr["app.name"],
    lang: "fr",
    display: "standalone",
    start_url: "/",
    background_color: AUBE_BRUME,
    theme_color: AUBE_BRUME,
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
