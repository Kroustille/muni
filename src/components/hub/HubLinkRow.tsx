import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { domainColor, domainTint, type DomainId } from "@/components/list-type-visual";

export type HubLinkRowProps = {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  domain?: DomainId;
  testId?: string;
};

/** One destination of a hub page: icon chip (domain colour when there is one), label, hint, chevron. */
export function HubLinkRow({ href, label, hint, icon: Icon, domain, testId }: HubLinkRowProps) {
  return (
    <Link
      href={href}
      data-testid={testId}
      className="flex min-h-14 items-center gap-3 rounded-card border border-trait bg-carte px-3 py-2.5 transition-colors duration-150 hover:border-sourdine"
    >
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-[10px] ${domain ? "" : "bg-plume-pale text-plume"}`}
        style={
          domain ? { backgroundColor: domainTint(domain), color: domainColor(domain) } : undefined
        }
      >
        <Icon className="size-5" strokeWidth={1.8} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold text-encre">{label}</span>
        <span className="min-h-5 truncate text-sm text-sourdine">{hint}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-sourdine" strokeWidth={1.8} aria-hidden />
    </Link>
  );
}
