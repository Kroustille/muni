import type { GoalProgress } from "@/application/memories-growth/goal-progress";
import { t } from "@/i18n";
import { goalRatio } from "./goal-format";

/**
 * Neutral progress gauge (015 US3): a calm track filled in the goal's colour. No red, no
 * warning state — a goal far from its target simply has a shorter bar.
 */
export function GoalProgressBar({
  progress,
  color,
  size = "md",
}: {
  progress: Pick<GoalProgress, "count" | "target">;
  color: string;
  size?: "md" | "lg";
}) {
  const target = progress.target ?? 0;
  const percent = Math.round(goalRatio(progress) * 100);
  const label = t("progression.goals.progressLabel")
    .replace("{count}", String(progress.count))
    .replace("{target}", String(target));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={Math.min(progress.count, target)}
      className={`w-full overflow-hidden rounded-full bg-trait ${size === "lg" ? "h-3" : "h-2"}`}
      data-testid="goal-progress-bar"
    >
      <div
        className="h-full rounded-full transition-[width] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
        style={{ width: `${percent}%`, backgroundColor: color }}
      />
    </div>
  );
}
