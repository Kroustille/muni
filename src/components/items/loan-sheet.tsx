"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { loanEdit, loanReturnEdit } from "@/application/direct-edit/work-edits";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { PersonSheet } from "@/components/direct-edit/person-sheet";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { Button } from "@/components/ui/Button";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";

import {
  createItemPicks,
  isLent,
  LOAN_FIELDS,
  loanMessage,
  loanSince,
  setPerson,
} from "./item-picks";

/**
 * « Prêté à » (028 FR-016): a name lends the book from today, then the sheet stays open on
 * « Depuis le » and « Marquer comme rendu ». One toast on closing undoes all of it.
 */
export function LoanSheet({
  item,
  today,
  open,
  onClose,
}: {
  item: Item;
  today: string;
  open: boolean;
  onClose(): void;
}): ReactNode {
  const { apply, show } = useDirectEdit();
  const [picks] = useState(() =>
    createItemPicks({ apply, show, fields: LOAN_FIELDS, say: loanMessage }),
  );
  const [dating, setDating] = useState(false);
  const [failed, setFailed] = useState(false);
  const returning = useRef(false);
  const focus = useSheetFocus("loan", isLent(item));

  // The page left with the sheet open is one more way of closing it.
  useEffect(() => () => void picks.closed(), [picks]);

  const { id, loanedToPersonId, loanedTo, loanedAt } = item;

  const close = () => {
    setDating(false);
    setFailed(false);
    onClose();
    focus.closed();
    void picks.closed();
  };
  const giveBack = async () => {
    if (returning.current) return;
    returning.current = true;
    try {
      await picks.pick(loanReturnEdit(id));
      focus.leaves(false);
      close();
    } catch {
      setFailed(true);
    } finally {
      returning.current = false;
    }
  };
  const lendSince = (day: string) => {
    if (loanedToPersonId === null) return;
    setFailed(false);
    picks.pick(loanEdit(id, loanedToPersonId, day)).catch(() => setFailed(true));
  };

  return (
    <>
      <PersonSheet
        open={open}
        onClose={close}
        title={t("books.loan.to")}
        personId={setPerson(loanedToPersonId, loanedTo)}
        onPick={async (person) => {
          setFailed(false);
          await picks.pick(
            loanEdit(id, person.id, loanSince(item, person.id, today)),
            person.created ? person.id : null,
          );
          focus.leaves(true);
        }}
      >
        <LoanDetails
          name={loanedToPersonId === null ? loanedTo : null}
          since={loanedAt}
          today={today}
          failed={failed}
          onDate={loanedToPersonId === null ? undefined : () => setDating(true)}
          onReturn={() => void giveBack()}
        />
      </PersonSheet>
      <DateSheet
        open={open && dating}
        onClose={() => setDating(false)}
        title={t("books.loan.since")}
        value={loanedAt}
        today={today}
        chips={["today", "yesterday"]}
        onPick={lendSince}
      />
    </>
  );
}

/** Under the name, once the book is lent; exported for its test. */
export function LoanDetails({
  name,
  since,
  today,
  failed,
  onDate,
  onReturn,
}: {
  /** The name from before people (017), which the sheet can't show itself. */
  name: string | null;
  since: string | null;
  today: string;
  failed: boolean;
  /** Absent without a person: a day belongs to someone. */
  onDate?(): void;
  onReturn(): void;
}): ReactNode {
  const day = since === null ? null : formatCalendarDateFr(since, today);
  return (
    <>
      {name === null ? null : <p className="font-semibold [overflow-wrap:anywhere]">{name}</p>}
      {onDate === undefined ? null : (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="text-[0.9375rem] text-sourdine">{t("books.loan.since")}</span>
          <Button
            variant="secondary"
            size="sm"
            aria-label={
              day === null
                ? undefined
                : t("edit.openValue", { field: t("edit.name.loanedAt"), value: day })
            }
            data-testid="loan-sheet-since"
            onClick={onDate}
          >
            {day ?? t("edit.date.choose")}
          </Button>
        </div>
      )}
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        data-testid="loan-sheet-return"
        onClick={onReturn}
      >
        {t("books.loan.return")}
      </Button>
      {failed ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}
    </>
  );
}
