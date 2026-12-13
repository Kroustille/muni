/** Class recipes for buttons (016 "Aube"). Shared by <Button>, <IconButton> and links styled as buttons. */

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "inline-flex select-none items-center justify-center gap-2 rounded-control font-semibold transition-[filter,background-color,border-color,color] duration-150 disabled:pointer-events-none disabled:opacity-50";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-aube text-sur-aube hover:brightness-95 active:brightness-90",
  secondary: "border border-trait bg-carte text-encre hover:border-sourdine",
  quiet: "bg-transparent text-plume hover:bg-plume-pale",
  danger: "bg-danger text-surface hover:brightness-95 active:brightness-90",
};

/** Every size keeps a 44px minimum touch target; sm only tightens padding and type. */
const SIZE: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3 text-sm",
  md: "min-h-11 px-4 text-base",
  lg: "min-h-12 px-5 text-base",
};

export type ButtonStyleOptions = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
}: ButtonStyleOptions = {}): string {
  return [BASE, VARIANT[variant], SIZE[size], fullWidth ? "w-full" : "", className]
    .filter(Boolean)
    .join(" ");
}

/** « Supprimer » on a detail page: quiet sourdine text with a 44px target, never red (FR-003). */
export const QUIET_DELETE_CLASSES =
  "inline-flex min-h-11 w-fit items-center rounded-control px-3 text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre";

const ICON_VARIANT: Record<ButtonVariant, string> = {
  primary: VARIANT.primary,
  secondary: VARIANT.secondary,
  quiet: "bg-transparent text-sourdine hover:bg-brume hover:text-encre",
  danger: "bg-transparent text-danger hover:bg-brume",
};

export function iconButtonClasses({
  variant = "quiet",
  className = "",
}: Pick<ButtonStyleOptions, "variant" | "className">): string {
  return [
    "inline-flex size-11 shrink-0 items-center justify-center rounded-control transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50",
    ICON_VARIANT[variant],
    className,
  ]
    .filter(Boolean)
    .join(" ");
}
