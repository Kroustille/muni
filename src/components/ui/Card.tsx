import type { HTMLAttributes, ReactNode } from "react";

type CardElement = "div" | "section" | "article" | "li";
type CardPadding = "none" | "sm" | "md";

const PADDING: Record<CardPadding, string> = {
  none: "",
  sm: "p-3",
  md: "p-4",
};

export function cardClasses({
  padding = "md",
  className = "",
}: { padding?: CardPadding; className?: string } = {}): string {
  return ["rounded-card border border-trait bg-carte text-encre", PADDING[padding], className]
    .filter(Boolean)
    .join(" ");
}

export type CardProps = HTMLAttributes<HTMLElement> & {
  as?: CardElement;
  padding?: CardPadding;
  children: ReactNode;
};

/** Surface for grouped content: carte background, trait hairline, 16px radius. */
export function Card({
  as: Element = "div",
  padding = "md",
  className = "",
  children,
  ...rest
}: CardProps) {
  return (
    <Element className={cardClasses({ padding, className })} {...rest}>
      {children}
    </Element>
  );
}
