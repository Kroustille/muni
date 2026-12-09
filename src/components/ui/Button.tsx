import type { ButtonHTMLAttributes } from "react";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "@/components/ui/button-styles";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
};

/**
 * Primary = aube fill (one per screen), secondary = outlined card, quiet = plume text,
 * danger = confirmations of irreversible actions only. data-variant lets e2e count primaries.
 */
export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      data-variant={variant}
      className={buttonClasses({ variant, size, fullWidth, className })}
      {...rest}
    />
  );
}
