"use client";

import { Check, ChevronRight, Plus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";

import { domainColor, domainTint, type DomainId } from "@/components/list-type-visual";
import { Cover } from "@/components/ui/Cover";
import { IconButton } from "@/components/ui/IconButton";
import { t } from "@/i18n";

export type ResultRowState = "idle" | "adding" | "added" | "exists";

export type ResultLeading =
  /** Book cover / film poster from `/api/covers/*`; null or absent keeps the placeholder. */
  | { kind: "cover"; domain: DomainId; coverSrc?: string | null }
  | { kind: "icon"; domain: DomainId; icon: LucideIcon };

export type ResultRowProps = {
  title: string;
  meta?: string | null;
  leading: ResultLeading;
  state: ResultRowState;
  /** Aube tile on the « + » (first catalog row only); others use a brume tile. */
  emphasis?: boolean;
  /** Accessible name of the « + » button. */
  addLabel?: string;
  onAdd?: () => void;
  /** Rows that open something (« Déjà chez toi », « Déjà dans ta bibliothèque »). */
  href?: string;
  onNavigate?: () => void;
  /** Extra content under the row: status choice, « Compléter », artist field, error. */
  children?: ReactNode;
  /** `exists` rows only: one action under the link (« Je l'ai », 018). */
  action?: ReactNode;
  /** Stable hooks for tests: `data-catalog`, `data-manual`, `data-local`. */
  dataAttributes?: Record<`data-${string}`, string>;
};

function Leading({ leading, title }: { leading: ResultLeading; title: string }) {
  if (leading.kind === "cover") {
    return <Cover title={title} domain={leading.domain} src={leading.coverSrc} size="s" />;
  }
  const Icon = leading.icon;
  return (
    <span
      aria-hidden
      className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px]"
      style={{
        backgroundColor: domainTint(leading.domain, 16),
        color: domainColor(leading.domain),
      }}
    >
      <Icon className="size-[18px]" strokeWidth={1.9} />
    </span>
  );
}

function Text({ title, meta }: { title: string; meta?: string | null }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="line-clamp-2 text-[0.9375rem] leading-snug font-semibold text-encre">
        {title}
      </span>
      {meta ? <span className="line-clamp-1 text-[0.8125rem] text-sourdine">{meta}</span> : null}
    </span>
  );
}

/**
 * One quick-add result (ui-routes « Result row »): cover or icon tile, title, one meta line and a
 * trailing « + ». `data-state` moves idle → adding → added; `exists` rows open the item instead.
 */
export function ResultRow({
  title,
  meta,
  leading,
  state,
  emphasis = false,
  addLabel,
  onAdd,
  href,
  onNavigate,
  children,
  action,
  dataAttributes = {},
}: ResultRowProps) {
  const grid = "grid min-h-14 grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-3";

  if (href !== undefined) {
    return (
      <li data-testid="quick-add-result" data-state={state} {...dataAttributes}>
        <Link
          href={href}
          onClick={onNavigate}
          className={`${grid} rounded-xl border border-transparent py-1.5 pr-2.5 pl-2 hover:bg-brume`}
        >
          <Leading leading={leading} title={title} />
          <Text title={title} meta={meta} />
          <ChevronRight className="size-5 text-sourdine" strokeWidth={1.75} aria-hidden />
        </Link>
        {action ? <div className="flex pb-1.5 pl-[54px]">{action}</div> : null}
      </li>
    );
  }

  return (
    <AddableRow
      title={title}
      meta={meta}
      leading={leading}
      state={state}
      emphasis={emphasis}
      addLabel={addLabel}
      onAdd={onAdd}
      dataAttributes={dataAttributes}
      grid={grid}
    >
      {children}
    </AddableRow>
  );
}

function AddableRow({
  title,
  meta,
  leading,
  state,
  emphasis,
  addLabel,
  onAdd,
  children,
  dataAttributes,
  grid,
}: Omit<ResultRowProps, "href" | "onNavigate"> & { grid: string }) {
  const extrasRef = useRef<HTMLDivElement>(null);
  const previous = useRef(state);

  // The « + » disappears once added: move focus to the status choice (or « Compléter »).
  useEffect(() => {
    if (previous.current === "adding" && state === "added") {
      const extras = extrasRef.current;
      const target =
        extras?.querySelector<HTMLElement>('[aria-selected="true"]') ??
        extras?.querySelector<HTMLElement>("a[href], button:not(:disabled)");
      target?.focus({ preventScroll: true });
    }
    previous.current = state;
  }, [state]);

  const added = state === "added";
  return (
    <li
      data-testid="quick-add-result"
      data-state={state}
      {...dataAttributes}
      className={`rounded-xl border ${
        added
          ? "border-[color-mix(in_srgb,var(--aube)_35%,transparent)] bg-[linear-gradient(160deg,var(--aube-pale),var(--carte))]"
          : "border-transparent"
      }`}
    >
      <div className={`${grid} py-1 pl-2`}>
        <Leading leading={leading} title={title} />
        <Text title={title} meta={meta} />
        {added ? (
          <span className="flex min-h-11 items-center gap-1 pr-3 text-sm font-semibold text-aube-texte">
            <Check className="size-4" strokeWidth={2.4} aria-hidden />
            {t("quickAdd.added")}
          </span>
        ) : (
          <IconButton
            label={addLabel ?? t("quickAdd.add").replace("{title}", title)}
            disabled={state === "adding"}
            aria-busy={state === "adding" || undefined}
            onClick={onAdd}
            icon={
              <span
                className={`flex size-8 items-center justify-center rounded-[9px] ${
                  emphasis ? "bg-aube text-sur-aube" : "bg-brume text-encre"
                }`}
              >
                <Plus className="size-[18px]" strokeWidth={2.6} />
              </span>
            }
          />
        )}
      </div>
      {children ? (
        <div ref={extrasRef} className="flex flex-col gap-2 px-2 pb-2">
          {children}
        </div>
      ) : null}
    </li>
  );
}
