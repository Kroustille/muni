"use client";

import {
  COMPOSITION_STAGES,
  OPTIONAL_STAGES,
  stageRank,
  type CompositionStage,
} from "@/domain/music-practice/composition-stage";
import { t } from "@/i18n";
import { shortStageLabel, stageLabel } from "./composition-format";

/** The accessible name of a stage button: « Sound design, facultatif, étape actuelle ». */
function accessibleName(stage: CompositionStage, current: boolean): string {
  let name = stageLabel(stage);
  if (OPTIONAL_STAGES.has(stage)) name = t("musicPractice.stage.optional", { stage: name });
  return current ? t("musicPractice.stage.current", { stage: name }) : name;
}

/**
 * The seven stages as one row of buttons (ui-routes § Composition page): done stages filled, the
 * current one a ring in the music colour, later ones empty; the label is always written. One tap
 * sets the stage; « Sorti » opens the release sheet (the parent decides).
 */
export function CompositionStepper({
  stage,
  onPick,
}: {
  stage: CompositionStage | null;
  onPick: (stage: CompositionStage) => void;
}) {
  const currentRank = stageRank(stage);
  return (
    // Seven stages don't fit a narrow screen or large text: they go on several lines there.
    <div className="@container" data-field="stage" data-pattern="choice">
      <ol
        aria-label={t("musicPractice.composition.stepperLabel")}
        className="grid grid-cols-7 gap-0.5 @max-[20rem]:grid-cols-[repeat(auto-fit,minmax(2.75rem,1fr))]"
        data-testid="composition-stepper"
      >
        {COMPOSITION_STAGES.map((value, index) => {
          const rank = stageRank(value);
          const current = value === stage;
          const done = rank < currentRank;
          return (
            <li key={value} className="relative flex min-w-0 flex-col items-center">
              {index > 0 ? (
                <span
                  aria-hidden
                  className={`@max-[20rem]:hidden absolute top-[19px] right-1/2 h-0.5 w-full -translate-y-1/2 ${
                    rank <= currentRank ? "bg-musique" : "bg-trait"
                  }`}
                />
              ) : null}
              <button
                type="button"
                aria-current={current ? "step" : undefined}
                onClick={() => onPick(value)}
                className="relative z-10 flex min-h-11 w-full min-w-11 flex-col items-center gap-1 rounded-control pt-3 pb-1 transition-colors duration-150 hover:bg-brume"
                data-testid={`composition-stage-${value}`}
              >
                <span
                  aria-hidden
                  className={`block size-3.5 rounded-full border-2 ${
                    current
                      ? "border-musique bg-carte ring-4 ring-[color-mix(in_srgb,var(--musique)_22%,transparent)]"
                      : done
                        ? "border-musique bg-musique"
                        : "border-trait bg-carte"
                  }`}
                />
                <span
                  aria-hidden
                  className={`max-w-full truncate @max-[20rem]:overflow-visible @max-[20rem]:whitespace-normal @max-[20rem]:[overflow-wrap:anywhere] text-center text-[0.6875rem] leading-tight ${
                    current ? "font-bold text-encre" : "font-medium text-sourdine"
                  }`}
                >
                  {shortStageLabel(value)}
                </span>
                {/* The full name is read; the short label under the dot is only seen (no aria-label
                  that would not contain « Dév. », WCAG 2.5.3). */}
                <span className="sr-only">{accessibleName(value, current)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
