import Image from "next/image";
import { BRAND_MARK_SRC } from "@/app/app-icons";
import { t } from "@/i18n";

const SIZES = {
  /** Top of the sign-in screen. */
  lg: { mark: 52, gap: "gap-3", text: "text-[1.875rem]" },
  /** Desktop sidebar header. */
  md: { mark: 30, gap: "gap-2.5", text: "text-2xl" },
} as const;

/**
 * Muni's mark (the app icon's tile, public/icon.svg) and the « Muni » wordmark in Gabarito.
 * The tile is opaque, so it reads the same on the light and dark grounds; the image is
 * decorative because the wordmark next to it carries the name.
 */
export function BrandMark({
  size = "lg",
  className = "",
}: {
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const { mark, gap, text } = SIZES[size];
  return (
    <div className={`flex items-center ${gap} ${className}`} data-testid="brand-mark">
      <Image
        src={BRAND_MARK_SRC}
        alt=""
        width={mark}
        height={mark}
        unoptimized
        loading="eager"
        className="shrink-0"
      />
      <span
        className={`font-display leading-none font-extrabold tracking-tight text-encre ${text}`}
      >
        {t("app.name")}
      </span>
    </div>
  );
}
