"use client";

import { Check, Search, UserPlus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";

import { PERSON_NAME_MAX, type Person } from "@/domain/person";
import { EntityTile } from "@/components/people-places/entity-tile";
import { usePeople } from "@/components/people-places/person-field";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { getPeoplePlacesUseCases } from "@/composition/client";
import { t } from "@/i18n";

import { createByName, personOptions } from "./person-sheet-logic";

export type PersonSheetProps = {
  open: boolean;
  onClose(): void;
  title: string;
  personId: string | null;
  /**
   * `onClose` follows at once, before React renders again: what `onPick` learned for the toast
   * goes in a ref, not in a state.
   */
  onPick(person: { id: string; created: boolean }): Promise<void>;
  onRemove?(): Promise<void>;
  /** Shown once someone is set: the loan's date. With it, a pick doesn't close the sheet. */
  children?: ReactNode;
  testId?: string;
};

/**
 * One person (028 FR-006, FR-014): names at once, a search, « Nouvelle personne « … » » last. Only
 * a tap on one of them sets someone: what is typed is a search, and closing drops it.
 */
export function PersonSheet(props: PersonSheetProps): ReactNode {
  if (!props.open) return null;
  return <OpenPersonSheet {...props} />;
}

function OpenPersonSheet({
  onClose,
  title,
  personId,
  onPick,
  onRemove,
  children,
  testId = "person-sheet",
}: PersonSheetProps) {
  const people = usePeople();
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const staysOpen = children !== undefined;

  useEffect(() => {
    let gone = false;
    void getPeoplePlacesUseCases()
      .then((useCases) => useCases.people.list())
      .then(() => {
        if (!gone) setLoaded(true);
      });
    return () => {
      gone = true;
    };
  }, []);

  /** One choice at a time: a second tap does nothing. */
  const choose = async (task: () => Promise<void>, closes: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setFailed(false);
    try {
      await task();
      if (closes) return onClose();
      setQuery("");
      bodyRef.current?.focus();
      bodyRef.current?.scrollIntoView({ block: "start" });
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  };

  return (
    <Sheet open onClose={onClose} title={title} testId={testId} initialFocusRef={bodyRef}>
      <PersonSheetBody
        bodyRef={bodyRef}
        title={title}
        people={people}
        loaded={loaded}
        personId={personId}
        query={query}
        failed={failed}
        onQuery={setQuery}
        onPick={(person) =>
          void choose(() => onPick({ id: person.id, created: false }), !staysOpen)
        }
        onCreate={(name) =>
          void choose(async () => {
            const useCases = await getPeoplePlacesUseCases();
            await onPick(await createByName(useCases.people, name));
          }, !staysOpen)
        }
        onRemove={onRemove && (() => void choose(onRemove, true))}
      >
        {children}
      </PersonSheetBody>
    </Sheet>
  );
}

const ROW = "flex min-h-14 w-full items-center gap-3 rounded-control px-1 text-left hover:bg-brume";

/** What the sheet holds, without state; exported for its test. */
export function PersonSheetBody({
  bodyRef,
  title,
  people,
  loaded,
  personId,
  query,
  failed,
  onQuery,
  onPick,
  onCreate,
  onRemove,
  children,
}: {
  bodyRef?: RefObject<HTMLDivElement | null>;
  title: string;
  people: readonly Person[];
  /** False: nobody read yet, which isn't « nobody ». */
  loaded: boolean;
  personId: string | null;
  query: string;
  failed: boolean;
  onQuery(query: string): void;
  onPick(person: Person): void;
  onCreate(name: string): void;
  onRemove?(): void;
  children?: ReactNode;
}) {
  const listId = useId();
  const { found, create } = personOptions(people, query);
  const current = people.find((person) => person.id === personId);

  return (
    <div
      ref={bodyRef}
      // The sheet opens on its names, not on the keyboard of the search.
      tabIndex={-1}
      role="group"
      aria-label={title}
      // `relative` holds the hidden label: below the fold it would stretch the sheet, and shift it.
      className="relative flex flex-col gap-3 pt-1 outline-none"
    >
      {personId !== null && (children !== undefined || onRemove !== undefined) ? (
        <div className="flex flex-col gap-3 border-b border-trait pb-3">
          <div className="flex min-h-11 flex-wrap items-center gap-3">
            {current === undefined ? null : (
              <>
                <EntityTile kind="person" name={current.name} size="sm" />
                <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                  {current.name}
                </span>
              </>
            )}
            {onRemove === undefined ? null : (
              <Button
                variant="quiet"
                size="sm"
                className="ml-auto"
                data-testid="person-sheet-remove"
                onClick={onRemove}
              >
                {t("edit.person.remove")}
              </Button>
            )}
          </div>
          {children}
        </div>
      ) : null}

      <label className="flex min-h-11 items-center gap-2 rounded-control border border-controle bg-carte px-3 focus-within:outline-2 focus-within:outline-plume">
        <Search className="size-5 shrink-0 text-sourdine" strokeWidth={1.75} aria-hidden />
        <span className="sr-only">{t("edit.person.search")}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder={t("edit.person.search")}
          className="min-h-10 min-w-0 flex-1 bg-transparent text-base outline-none"
          autoComplete="off"
          autoCapitalize="words"
          maxLength={PERSON_NAME_MAX}
          aria-controls={listId}
          data-testid="person-sheet-search"
        />
      </label>

      {failed ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}

      {loaded && people.length === 0 && create === null ? (
        <p className="text-sm text-sourdine">{t("edit.person.nobody")}</p>
      ) : null}

      <ul id={listId} aria-label={t("edit.person.names")} className="flex flex-col">
        {found.map((person) => (
          <li key={person.id}>
            <button
              type="button"
              className={ROW}
              aria-pressed={person.id === personId}
              data-testid="person-sheet-option"
              onClick={() => onPick(person)}
            >
              <EntityTile kind="person" name={person.name} size="sm" />
              <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                {person.name}
              </span>
              {person.id === personId ? (
                <Check className="size-5 shrink-0 text-plume" strokeWidth={2.4} aria-hidden />
              ) : null}
            </button>
          </li>
        ))}
        {create === null ? null : (
          <li>
            <button
              type="button"
              className={ROW}
              data-testid="person-sheet-create"
              onClick={() => onCreate(create)}
            >
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-plume-pale text-plume"
              >
                <UserPlus className="size-[1.125rem]" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1 font-semibold text-plume [overflow-wrap:anywhere]">
                {t("people.field.create", { query: create })}
              </span>
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
