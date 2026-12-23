/** One way to follow a goal, with its hint: a card, on the goal's form and in its sheet. */
export const choiceCardClasses = (chosen: boolean): string =>
  `flex flex-col gap-0.5 rounded-control border px-3.5 py-3 text-left [overflow-wrap:anywhere] hyphens-auto transition-colors duration-150 ${
    chosen ? "border-plume bg-plume-pale" : "border-trait bg-carte hover:border-sourdine"
  }`;
