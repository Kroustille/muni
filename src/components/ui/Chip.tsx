import type { ButtonHTMLAttributes, ReactNode } from "react";
import { domainColor, domainTint, type DomainId } from "@/components/list-type-visual";
import { chipClasses, filterChipClasses } from "@/components/ui/chip-styles";

export type ChipProps = {
  children: ReactNode;
  /** Domain colour for the leading swatch and tint; plume when omitted. */
  domain?: DomainId;
  className?: string;
};

/** Passive label (tag, mood, person). Domain colour shows only as a small swatch. */
export function Chip({ children, domain, className = "" }: ChipProps) {
  const color = domain ? domainColor(domain) : "var(--plume)";
  const tint = domain ? domainTint(domain) : "color-mix(in srgb, var(--plume) 14%, transparent)";
  return (
    <span className={chipClasses(className)} style={{ backgroundColor: tint }}>
      <span
        aria-hidden
        className="size-2.5 shrink-0 rounded-[3px]"
        style={{ backgroundColor: color }}
      />
      {children}
    </span>
  );
}

export type FilterChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed"> & {
  selected: boolean;
};

/** Toggle chip for filters: aria-pressed, plume-pale fill when selected, 44px tall. */
export function FilterChip({
  selected,
  className = "",
  type = "button",
  ...rest
}: FilterChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={filterChipClasses(selected, className)}
      {...rest}
    />
  );
}
