"use client";

import { User, UserPlus } from "lucide-react";
import { useState } from "react";

import type { AddedSouvenir, QuickAddPersonPick } from "@/application/quick-add/quick-add-actions";
import { chipClasses } from "@/components/ui/chip-styles";
import { t } from "@/i18n";
import { PersonCombobox } from "./person-field";

/**
 * « Avec qui ? » under a souvenir just added in quick add (017 T1748, FR-027): optional; each
 * pick (or « Nouvelle personne « … » », or a name and Return) is linked at once and listed as a
 * chip, and the field clears for the next one. Skipping it changes nothing.
 */
export function QuickAddWithWhom({
  entry,
  onPick,
}: {
  entry: AddedSouvenir;
  onPick: (pick: QuickAddPersonPick) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const people = entry.people ?? [];

  const pick = (choice: QuickAddPersonPick) => {
    onPick(choice);
    setText("");
  };

  return (
    <div className="flex flex-col gap-2 px-1" data-testid="quick-add-with-whom-block">
      {people.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label={t("quickAdd.withWhom")}>
          {people.map((person) => (
            <li
              key={person.id}
              className={chipClasses("min-h-8 text-sm")}
              style={{ backgroundColor: "color-mix(in srgb, var(--plume) 14%, transparent)" }}
              data-testid="quick-add-with-whom-chip"
            >
              <User className="size-3.5 shrink-0 text-plume" strokeWidth={2} aria-hidden />
              {person.name}
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() !== "") pick({ name: text });
          }}
        >
          <PersonCombobox
            label={t("quickAdd.withWhom")}
            showLabel={false}
            text={text}
            onTextChange={setText}
            onPickPerson={(person) => pick({ id: person.id, name: person.name })}
            onPickNew={(name) => pick({ name })}
            exclude={new Set(people.map((person) => person.id))}
            placeholder={t("quickAdd.withWhom")}
            autoFocus
            inlineList
            testId="quick-add-with-whom"
          />
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-plume hover:bg-plume-pale"
          data-testid="quick-add-with-whom-open"
        >
          <UserPlus className="size-4" strokeWidth={2} aria-hidden />
          {t("quickAdd.withWhom")}
        </button>
      )}
    </div>
  );
}
