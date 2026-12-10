import { permanentRedirect } from "next/navigation";

/** The old « Plus » hub (016): old links, bookmarks and the installed PWA land on Pratiques. */
export default function MorePage() {
  permanentRedirect("/pratiques");
}
