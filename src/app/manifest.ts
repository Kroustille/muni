import type { MetadataRoute } from "next";
import fr from "@/i18n/fr.json";
import { MANIFEST_ICONS } from "./app-icons";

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
    icons: MANIFEST_ICONS,
  };
}
