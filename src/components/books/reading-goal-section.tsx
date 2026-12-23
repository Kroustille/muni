"use client";

import type { FieldEdit } from "@/application/direct-edit/types";
import { isAnnualTarget } from "@/application/shared/annual-goal";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectNumber } from "@/components/direct-edit/direct-number";
import { cardClasses } from "@/components/ui/Card";
import { t, tPlural } from "@/i18n";

const FIELD = "target";

const goalEdit = (id: string, targetCount: number | null): FieldEdit => ({
  owner: { kind: "reading_goal", id },
  change: () => ({ targetCount }),
});

/**
 * What is typed as the year's goal: a whole number of books, or why it can't be one. Emptied, a
 * goal comes back; a first one left empty was never asked for.
 */
export function parseGoalTarget(
  text: string,
  current: number | null,
): number | null | { error: string } {
  const typed = text.trim();
  if (typed === "" && current === null) return null;
  const count = /^\d+$/u.test(typed) ? Number(typed) : Number.NaN;
  if (isAnnualTarget(count)) return count;
  return { error: t("books.insights.goal.invalid") };
}

type Goal = { finished: number; target: number | null };

/**
 * « Objectif de lecture »: « 3 / 12 livres », the 12 changed where it is read (028). Without a goal,
 * the books read alone, and « + Objectif ».
 */
export function ReadingGoalSection({
  year,
  onSaved,
  ...goal
}: Goal & { year: number; onSaved(): Promise<void> }) {
  return (
    <DirectEditScope owner={{ kind: "reading_goal", id: String(year) }} onSaved={onSaved}>
      <section
        className={cardClasses({ className: "flex flex-col gap-3" })}
        data-testid="reading-goal"
      >
        <h2 className="text-lg font-medium">{t("books.insights.goal.title")}</h2>
        <GoalLine {...goal} year={year} />
      </section>
    </DirectEditScope>
  );
}

function GoalLine({ finished, target, year }: Goal & { year: number }) {
  const { open, openField, apply, show } = useDirectEdit();
  const counted = target !== null || openField === FIELD;
  const add = {
    field: FIELD,
    label: t("edit.label.objective"),
    name: t("edit.label.objective").toLocaleLowerCase("fr"),
    onOpen: () => open(FIELD),
  };

  return (
    <>
      <div className={counted ? "flex items-start gap-x-2" : "flex flex-col"}>
        <p
          className={`flex min-h-11 items-center tabular-nums ${counted ? "shrink-0" : ""}`}
          data-testid="reading-goal-count"
        >
          {counted
            ? t("books.insights.goal.progress", { count: finished })
            : tPlural("books.insights.goal.alone", finished, { year })}
        </p>
        <DirectNumber
          field={FIELD}
          name={t("edit.name.objective")}
          value={target}
          read={(count) => tPlural("library.count.books", count)}
          parse={(text) => parseGoalTarget(text, target)}
          onCommit={async (next) => {
            const undo = await apply(goalEdit(String(year), next));
            if (undo === null) return;
            show(
              undo,
              t(target === null ? "books.insights.goal.added" : "books.insights.goal.saved"),
            );
          }}
        />
      </div>
      {target === null ? <AddLine fields={[add]} /> : null}
      {/* The room of « + Objectif »: what is below stays under the finger. */}
      {target === null && counted ? <div className="min-h-11" aria-hidden /> : null}
    </>
  );
}
