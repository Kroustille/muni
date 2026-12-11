"use client";

import { Lightbulb, Plus } from "lucide-react";

import { domainColor, domainTint } from "@/components/list-type-visual";

import { ideaSaveRowText } from "./quick-add-labels";

/**
 * « Noter l'idée » (021 FR-005, ui-routes « Save row »): the « Idée » chip's one action. The whole
 * row is the tap target; it never takes focus from the field, so the keyboard stays up for the
 * next idea.
 */
export function IdeaSaveRow({
  text,
  saving,
  onSave,
}: {
  text: string;
  saving: boolean;
  onSave: () => void;
}) {
  const { title, meta } = ideaSaveRowText(text);
  return (
    <button
      type="button"
      data-testid="quick-add-idea-save"
      data-manual="idea"
      aria-busy={saving || undefined}
      disabled={saving}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onSave}
      className="grid min-h-14 w-full grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-transparent py-1 pr-2.5 pl-2 text-left transition-colors duration-150 hover:bg-brume disabled:opacity-60"
    >
      <span
        aria-hidden
        className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px]"
        style={{ backgroundColor: domainTint("idea", 16), color: domainColor("idea") }}
      >
        <Lightbulb className="size-[18px]" strokeWidth={1.9} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-[0.9375rem] leading-snug font-semibold text-encre">{title}</span>
        {meta ? <span className="line-clamp-1 text-[0.8125rem] text-sourdine">{meta}</span> : null}
      </span>
      <span aria-hidden className="flex size-11 items-center justify-center">
        <span className="flex size-8 items-center justify-center rounded-[9px] bg-aube text-sur-aube">
          <Plus className="size-[18px]" strokeWidth={2.6} />
        </span>
      </span>
    </button>
  );
}
