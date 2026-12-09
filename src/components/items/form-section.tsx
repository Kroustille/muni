import { useId, type ReactNode } from "react";
import { cardClasses } from "@/components/ui/Card";

/** One labelled group of the edit-mode form (016 ui-routes: fields grouped under section labels). */
export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cardClasses({ className: "flex flex-col gap-4" })}>
      <h2 id={id} className="text-base">
        {title}
      </h2>
      {children}
    </section>
  );
}
