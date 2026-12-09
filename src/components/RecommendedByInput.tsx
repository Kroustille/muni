"use client";

import { useEffect, useId, useState } from "react";
import { getItemUseCases } from "@/composition/client";
import { t, type MessageKey } from "@/i18n";
import { TextField } from "@/components/ui/TextField";

const recommendedByLabelKey = "field.recommendedBy" as MessageKey;

export type RecommendedByInputProps = {
  value: string;
  onChange: (value: string) => void;
};

export function RecommendedByInput({ value, onChange }: RecommendedByInputProps) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    void getItemUseCases().then(async (useCases) => {
      const refresh = async () => {
        const names = await useCases.recommenders(value);
        if (!cancelled) setSuggestions(names);
      };
      await refresh();
      unsubscribe = useCases.subscribe(() => {
        void refresh();
      });
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [value]);

  // Only while the field has focus, and never a lone echo of what is already typed.
  const visibleSuggestions = suggestions.filter((name) => name !== value);
  const showSuggestions = focused && value.length > 0 && visibleSuggestions.length > 0;

  return (
    <div className="relative">
      <TextField
        label={t(recommendedByLabelKey)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setFocused(false);
        }}
        role="combobox"
        aria-expanded={showSuggestions}
        aria-controls={showSuggestions ? listId : undefined}
        aria-autocomplete="list"
        autoComplete="off"
      />
      {showSuggestions ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-border bg-background shadow-sm"
        >
          {visibleSuggestions.map((name) => (
            <li
              key={name}
              role="option"
              aria-selected={false}
              className="cursor-pointer px-3 py-2 text-sm hover:bg-surface"
              onMouseDown={(event) => {
                event.preventDefault();
                onChange(name);
              }}
            >
              {name}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
