/**
 * Whether « Terminé quand ? » is on the page (028 FR-040, amended 2026-12-23): only right after
 * « Lu » or « Vu » was touched there. Once folded, the chip of the header has the day.
 */
export type FinishQuestion =
  | "folded"
  | "asked"
  /** Another field was opened since: it folds when that one closes, never under the finger. */
  | "leaving";

export type FinishQuestionEvent =
  | "finished_here"
  | "field_opened"
  | "field_closed"
  /** It covers the page: what folds behind it moves nothing being touched. */
  | "sheet_opened"
  /** « Annuler », another status, or a save that failed. */
  | "unfinished";

export function finishQuestion(state: FinishQuestion, event: FinishQuestionEvent): FinishQuestion {
  switch (event) {
    case "finished_here":
      return "asked";
    case "field_opened":
      return state === "asked" ? "leaving" : state;
    case "field_closed":
      return state === "leaving" ? "folded" : state;
    case "sheet_opened":
    case "unfinished":
      return "folded";
  }
}
