"use client";

import { useEffect, useState } from "react";

import { getPracticeExerciseUseCases, getPracticePlanUseCases } from "@/composition/client";
import { isoWeekdayFromCalendarDate } from "@/domain/fitness/adherence";
import { localCalendarDate } from "@/domain/music-practice-dates";
import type { PlanAssignment, PracticePlan } from "@/domain/practice-plan";
import type { PracticeExercise } from "@/domain/practice-exercise";
import { buttonClasses } from "@/components/ui/button-styles";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { t } from "@/i18n";
import { cardClasses } from "@/components/ui/Card";

export function PlanEditor({
  exercises: exercisesFromParent,
  onPlanUpdated,
}: {
  exercises?: PracticeExercise[];
  onPlanUpdated?: () => void;
}) {
  const [plan, setPlan] = useState<PracticePlan | undefined>();
  const [exercises, setExercises] = useState<PracticeExercise[]>([]);
  const [name, setName] = useState("");
  const [pickExerciseId, setPickExerciseId] = useState("");

  const refresh = async () => {
    const planUc = await getPracticePlanUseCases();
    const exerciseUc = await getPracticeExerciseUseCases();
    let active = await planUc.getActivePlan();
    if (active === undefined || active.deletedAt !== null) {
      active = await planUc.createPlan({ name: t("musicPractice.plan.name") });
    }
    setPlan(active);
    setName(active.name);
    setExercises((await exerciseUc.listExercises()).filter((row) => row.deletedAt === null));
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (exercisesFromParent !== undefined) {
      setExercises(exercisesFromParent.filter((row) => row.deletedAt === null));
    }
  }, [exercisesFromParent]);

  if (plan === undefined) return null;

  const savePlan = async (next: PracticePlan) => {
    const planUc = await getPracticePlanUseCases();
    const saved = await planUc.upsertPlan(next);
    setPlan(saved);
    onPlanUpdated?.();
  };

  const addAssignment = async () => {
    if (!pickExerciseId) return;
    const assignment: PlanAssignment = {
      id: crypto.randomUUID(),
      exerciseId: pickExerciseId,
      weekdays: [isoWeekdayFromCalendarDate(localCalendarDate())],
      specificDates: null,
      sortOrder: plan.assignments.length,
    };
    await savePlan({
      ...plan,
      name: name.trim() || plan.name,
      assignments: [...plan.assignments, assignment],
    });
    setPickExerciseId("");
  };

  return (
    <section
      className={cardClasses({ padding: "sm", className: "space-y-3" })}
      data-testid="plan-editor"
    >
      <h2 className="text-sm font-medium">{t("musicPractice.apprentissage.plan")}</h2>
      <TextField
        label={t("musicPractice.plan.name")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-full"
        data-testid="plan-name"
      />
      <Select
        label={t("musicPractice.plan.pickExercise")}
        value={pickExerciseId}
        onChange={(e) => setPickExerciseId(e.target.value)}
        options={[
          { value: "", label: t("musicPractice.plan.pickExercisePlaceholder") },
          ...exercises.map((exercise) => ({ value: exercise.id, label: exercise.title })),
        ]}
        className="w-full"
        data-testid="plan-pick-exercise"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClasses({ variant: "secondary", size: "sm" })}
          onClick={() => void addAssignment()}
          data-testid="plan-add-assignment"
        >
          {t("action.add")}
        </button>
        <button
          type="button"
          className={buttonClasses({ size: "sm" })}
          onClick={() => void savePlan({ ...plan, name: name.trim() || plan.name })}
          data-testid="plan-save"
        >
          {t("musicPractice.plan.save")}
        </button>
      </div>
      <ul className="text-sm">
        {plan.assignments.map((assignment) => {
          const exercise = exercises.find((row) => row.id === assignment.exerciseId);
          return (
            <li key={assignment.id} data-testid={`plan-assignment-${assignment.id}`}>
              {exercise?.title ?? assignment.exerciseId}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
