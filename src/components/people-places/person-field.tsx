"use client";

import { UserPlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import {
  personFieldMatches,
  type PersonFieldValue,
} from "@/application/people-places/person-field-value";
import { getPeoplePlacesUseCases } from "@/composition/client";
import { PERSON_NAME_MAX, type Person } from "@/domain/person";
import { t } from "@/i18n";
import { EntityTile } from "./entity-tile";
import { usePersonNames } from "./use-person-names";

/** Live people, French order; re-read on every local write or sync pull. Empty while loading. */
export function usePeople(): readonly Person[] {
  const [people, setPeople] = useState<readonly Person[]>([]);
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getPeoplePlacesUseCases().then((useCases) => {
      if (cancelled) return;
      const refresh = () =>
        void useCases.people.list().then((rows) => {
          if (!cancelled) setPeople(rows);
        });
      refresh();
      unsubscribe = useCases.people.subscribe(refresh);
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);
  return people;
}

export const FIELD_SHELL =
  "flex min-h-11 w-full items-center gap-2 rounded-control border border-controle bg-carte px-2 focus-within:border-plume focus-within:outline-2 focus-within:outline-plume";

type ComboboxProps = {
  label: string;
  /** Visible label above the field; false: announced only. */
  showLabel?: boolean;
  text: string;
  onTextChange: (text: string) => void;
  onPickPerson: (person: Person) => void;
  /** « Nouvelle personne « … » »: the typed name. */
  onPickNew: (name: string) => void;
  /** Ids not to propose (already picked). */
  exclude?: ReadonlySet<string>;
  /** Shown while a person is picked: no listbox, the token inside the field. */
  picked?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  placeholder?: string;
  autoFocus?: boolean;
  /** Shown under the field (`role="alert"`). */
  error?: string;
  /**
   * The proposals push the content down instead of floating over it, and scroll into view:
   * for a field near the bottom of a sheet (quick add « Avec qui ? »).
   */
  inlineList?: boolean;
  testId: string;
};

/**
 * The people combobox (017 ui-routes § Person field): `role="combobox"` over a listbox of
 * matching names, « Nouvelle personne « … » » last. Arrow keys move, Return picks, Échap closes.
 */
export function PersonCombobox({
  label,
  showLabel = true,
  text,
  onTextChange,
  onPickPerson,
  onPickNew,
  exclude,
  picked = false,
  leading,
  trailing,
  placeholder,
  autoFocus,
  error,
  inlineList = false,
  testId,
}: ComboboxProps) {
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const people = usePeople();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = picked ? { people: [], create: null } : personFieldMatches(people, text, exclude);
  const options = [
    ...matches.people.map((person) => ({ key: person.id, person })),
    ...(matches.create !== null ? [{ key: "new", person: null }] : []),
  ];
  const expanded = open && options.length > 0;

  useEffect(() => {
    if (inlineList && expanded) listRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [inlineList, expanded]);

  const pick = (index: number) => {
    const option = options[index];
    if (option === undefined) return;
    if (option.person !== null) onPickPerson(option.person);
    else if (matches.create !== null) onPickNew(matches.create);
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && options.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (current + 1) % options.length);
    } else if (event.key === "ArrowUp" && options.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (current <= 0 ? options.length - 1 : current - 1));
    } else if (event.key === "Enter" && expanded && active >= 0) {
      event.preventDefault();
      pick(active);
    } else if (event.key === "Escape" && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div className="relative flex flex-col gap-1.5">
      <label
        htmlFor={`${id}-input`}
        className={showLabel ? "text-sm text-muted" : "sr-only"}
      >
        {label}
      </label>
      <div className={FIELD_SHELL}>
        {leading}
        <input
          id={`${id}-input`}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${id}-option-${active}` : undefined}
          value={text}
          onChange={(event) => {
            onTextChange(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          autoCapitalize="words"
          autoFocus={autoFocus}
          maxLength={PERSON_NAME_MAX}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-h-10 min-w-0 flex-1 bg-transparent px-1 text-base text-encre placeholder:text-sourdine focus:outline-none"
          data-testid={testId}
        />
        {trailing}
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-erreur">
          {error}
        </p>
      ) : null}
      <ul
        ref={listRef}
        id={`${id}-list`}
        role="listbox"
        aria-label={t("people.field.matches")}
        hidden={!expanded}
        className={`${inlineList ? "" : "absolute top-full right-0 left-0 z-20 shadow-lg"} mt-1 max-h-72 overflow-y-auto rounded-card border border-trait bg-carte p-1`}
      >
        {options.map((option, index) => (
          <li
            key={option.key}
            id={`${id}-option-${index}`}
            role="option"
            aria-selected={index === active}
            // Keeps the input focused (and the list open) until the pick lands.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(index)}
            className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-control px-2 ${
              index === active ? "bg-plume-pale" : "hover:bg-brume"
            }`}
            data-testid={option.person ? `${testId}-option` : `${testId}-create`}
          >
            {option.person ? (
              <>
                <EntityTile kind="person" name={option.person.name} size="sm" />
                <span className="truncate font-semibold text-encre">{option.person.name}</span>
              </>
            ) : (
              <>
                <span
                  aria-hidden
                  className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-plume-pale text-plume"
                >
                  <UserPlus className="size-[1.125rem]" strokeWidth={1.75} />
                </span>
                <span className="truncate font-semibold text-plume">
                  {t("people.field.create").replace("{query}", matches.create ?? "")}
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * « Conseillé par » / « Prêté à » (017 FR-006, research R17): one person, shown as a token in
 * the field (initials, name, « Retirer {nom} »). Typing replaces the pick with plain text, which
 * the form resolves on save (`resolvePersonValue`).
 */
export function PersonField({
  label,
  value,
  onChange,
  onPick,
  testId,
  placeholder,
  autoFocus,
  error,
  showLabel = true,
}: {
  label: string;
  value: PersonFieldValue;
  onChange: (value: PersonFieldValue) => void;
  /** A person was picked or created (quick add saves it at once). */
  onPick?: (value: PersonFieldValue) => void;
  testId: string;
  placeholder?: string;
  autoFocus?: boolean;
  error?: string;
  showLabel?: boolean;
}) {
  const nameOf = usePersonNames();
  const picked = value.personId !== null;
  // A stored person is named by the directory (renames show at once).
  const name = picked ? (nameOf(value.personId!) ?? value.name) : value.name;
  const choose = (next: PersonFieldValue) => {
    onChange(next);
    onPick?.(next);
  };
  return (
    <PersonCombobox
      label={label}
      showLabel={showLabel}
      text={name}
      picked={picked}
      onTextChange={(typed) => onChange({ personId: null, name: typed })}
      onPickPerson={(person) => choose({ personId: person.id, name: person.name })}
      onPickNew={(typed) => {
        void getPeoplePlacesUseCases()
          .then((useCases) => useCases.people.findOrCreate(typed))
          .then(
            (person) => choose({ personId: person.id, name: person.name }),
            () => onChange({ personId: null, name: typed }),
          );
      }}
      placeholder={placeholder}
      autoFocus={autoFocus}
      error={error}
      leading={
        picked ? (
          <span data-testid={`${testId}-token`} className="flex">
            <EntityTile kind="person" name={name} size="sm" />
          </span>
        ) : null
      }
      trailing={
        name !== "" ? (
          <button
            type="button"
            onClick={() => onChange({ personId: null, name: "" })}
            aria-label={t("people.field.remove").replace("{name}", name)}
            className="-mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-sourdine hover:text-encre"
            data-testid={`${testId}-clear`}
          >
            <X className="size-4" strokeWidth={2} aria-hidden />
          </button>
        ) : null
      }
      testId={testId}
    />
  );
}
