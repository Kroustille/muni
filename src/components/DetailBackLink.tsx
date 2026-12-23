import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { t } from "@/i18n";

export type DetailBackLinkProps = {
  href: string;
  /** Name of the page it goes back to (« Livres »), shown and announced. */
  label: string;
};

/** « ← Livres » at the top of a detail page (016 ui-routes, `detail-back`). */
export function DetailBackLink({ href, label }: DetailBackLinkProps) {
  return (
    <Link
      href={href}
      data-testid="detail-back"
      aria-label={t("nav.backTo", { destination: label })}
      className="-ml-2 inline-flex min-h-11 w-fit max-w-full items-center gap-1 rounded-control pr-3 pl-1 text-sm font-semibold [overflow-wrap:anywhere] text-plume hover:bg-plume-pale"
    >
      <ChevronLeft className="size-5 shrink-0" strokeWidth={2} aria-hidden />
      {label}
    </Link>
  );
}
