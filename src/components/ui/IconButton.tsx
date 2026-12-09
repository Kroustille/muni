import type { ButtonHTMLAttributes, ReactNode } from "react";
import { iconButtonClasses, type ButtonVariant } from "@/components/ui/button-styles";

export type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label" | "children"
> & {
  /** Accessible name; required because the button only shows an icon. */
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
};

/** 44×44 icon-only button. Pass a lucide icon (it is hidden from assistive tech). */
export function IconButton({
  label,
  icon,
  variant = "quiet",
  className = "",
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      data-variant={variant}
      className={iconButtonClasses({ variant, className })}
      {...rest}
    >
      <span aria-hidden className="inline-flex">
        {icon}
      </span>
    </button>
  );
}
