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
  /** Cover or poster URL; without it a placeholder shows the title on the domain colour. */
  src?: string | null;
  size?: CoverSize;
  /** Hide from assistive tech when the title is already written next to the cover. */
  decorative?: boolean;
  className?: string;
};

/** Book cover / film poster, or a generated placeholder in the domain colour. */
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

  if (src) {
    return (
      <span
        {...a11y}
        className={`relative block shrink-0 overflow-hidden bg-trait ${s.box} ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- covers come from arbitrary catalog hosts */}
        <img src={src} alt="" loading="lazy" className="size-full object-cover" />
      </span>
    );
  }

  return (
    <span
      {...a11y}
      className={`flex shrink-0 items-end overflow-hidden font-display leading-[1.1] font-bold ${s.box} ${s.pad} ${s.spine} ${className}`}
      style={coverPlaceholderStyle(domain)}
    >
      <span className={`break-words ${s.text}`}>{title}</span>
    </span>
  );
}
